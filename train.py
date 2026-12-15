"""
RAVDESS Speech Emotion Recognition — Training Script
=====================================================

Usage (from backend/ directory with venv active):

    python -m ser.train
    python -m ser.train --epochs 5          # quick sanity check
    python -m ser.train --dataset-root C:\\path\\to\\dataset
    python -m ser.train --batch-size 32 --lr 5e-4

Outputs to ser/checkpoints/:
    best_model.pt       — best validation-loss checkpoint (weights only)
    metadata.json       — hyperparameters, label map, preprocessing params
    training_curves.png — loss + accuracy plots
    confusion_matrix.png
    classification_report.txt

Speaker-independent split (actor IDs, 1-based):
    Train : actors  1–20
    Val   : actors 21–22
    Test  : actors 23–24
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import random
import sys
import time
import warnings
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
import torch
import torch.nn as nn
from torch.optim import AdamW
from torch.optim.lr_scheduler import ReduceLROnPlateau
from torch.utils.data import DataLoader

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
logger = logging.getLogger("voxtext.ser.train")

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
BACKEND_DIR = Path(__file__).resolve().parent.parent
CHECKPOINT_DIR = Path(__file__).resolve().parent / "checkpoints"
CHECKPOINT_DIR.mkdir(parents=True, exist_ok=True)

BEST_CHECKPOINT = CHECKPOINT_DIR / "best_model.pt"
METADATA_FILE = CHECKPOINT_DIR / "metadata.json"
CURVES_FILE = CHECKPOINT_DIR / "training_curves.png"
CM_FILE = CHECKPOINT_DIR / "confusion_matrix.png"
REPORT_FILE = CHECKPOINT_DIR / "classification_report.txt"

# Default dataset location (nested structure from zenodo download)
DEFAULT_DATASET_ROOTS = [
    Path("C:/Users/gotlu/Downloads/Audio_Speech_Actors_01-24_16k/Audio_Speech_Actors_01-24_16k"),
    Path("C:/Users/gotlu/Downloads/Audio_Speech_Actors_01-24_16k"),
]

# Actor split (1-based actor IDs)
TRAIN_ACTORS = list(range(1, 21))   # actors 01–20
VAL_ACTORS   = [21, 22]             # actors 21–22
TEST_ACTORS  = [23, 24]             # actors 23–24

SEED = 42


# ---------------------------------------------------------------------------
# Reproducibility
# ---------------------------------------------------------------------------
def set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    try:
        import torch
        torch.manual_seed(seed)
        if torch.cuda.is_available():
            torch.cuda.manual_seed_all(seed)
        torch.backends.cudnn.deterministic = True
        torch.backends.cudnn.benchmark = False
    except ImportError:
        pass


# ---------------------------------------------------------------------------
# Dataset discovery and label parsing
# ---------------------------------------------------------------------------
def find_dataset_root(override: Optional[str] = None) -> Path:
    if override:
        p = Path(override)
        if p.is_dir():
            return p
        raise FileNotFoundError(f"Dataset root not found: {p}")
    for root in DEFAULT_DATASET_ROOTS:
        if root.is_dir():
            return root
    raise FileNotFoundError(
        "RAVDESS dataset not found at default location. "
        "Pass --dataset-root explicitly.\n"
        f"Tried: {[str(r) for r in DEFAULT_DATASET_ROOTS]}"
    )


def parse_filename(wav_path: Path) -> Optional[Tuple[str, int]]:
    """
    Parse RAVDESS filename → (label, actor_id).
    Format: 03-01-{emotion_code}-{intensity}-{statement}-{rep}-{actor}.wav
    Returns None for invalid filenames.
    """
    from ser.labels import CODE_TO_LABEL
    parts = wav_path.stem.split("-")
    if len(parts) != 7:
        return None
    emotion_code = parts[2]
    label = CODE_TO_LABEL.get(emotion_code)
    if label is None:
        return None
    try:
        actor_id = int(parts[6])
    except ValueError:
        return None
    return label, actor_id


def collect_samples(dataset_root: Path) -> List[Tuple[Path, str, int]]:
    """
    Walk the dataset directory and collect (wav_path, label, actor_id) tuples.
    Reports per-class statistics and warns about invalid files.
    """
    from ser.labels import CODE_TO_LABEL

    samples: List[Tuple[Path, str, int]] = []
    skipped = 0
    class_counts: Dict[str, int] = {k: 0 for k in CODE_TO_LABEL.values()}

    for wav_path in sorted(dataset_root.rglob("*.wav")):
        parsed = parse_filename(wav_path)
        if parsed is None:
            logger.warning(f"  Skipping (unparseable): {wav_path.name}")
            skipped += 1
            continue
        label, actor_id = parsed
        samples.append((wav_path, label, actor_id))
        class_counts[label] += 1

    logger.info(f"\nDataset summary — {len(samples)} valid files ({skipped} skipped)")
    logger.info("  Per-class distribution:")
    for lbl, cnt in sorted(class_counts.items()):
        logger.info(f"    {lbl:10s}: {cnt:4d} files")

    return samples


def split_samples(
    samples: List[Tuple[Path, str, int]]
) -> Tuple[List, List, List]:
    train, val, test = [], [], []
    for item in samples:
        _, _, actor_id = item
        if actor_id in TRAIN_ACTORS:
            train.append(item)
        elif actor_id in VAL_ACTORS:
            val.append(item)
        elif actor_id in TEST_ACTORS:
            test.append(item)
        else:
            logger.warning(f"Actor {actor_id} not assigned to any split — skipping")
    logger.info(
        f"\nSplit sizes — train: {len(train)}, val: {len(val)}, test: {len(test)}"
    )
    return train, val, test


# ---------------------------------------------------------------------------
# PyTorch Dataset with in-memory spectrogram caching
# ---------------------------------------------------------------------------
class RAVDESSDataset:
    def __init__(self, samples: List[Tuple[Path, str, int]], augment: bool = False):
        from ser.labels import LABEL_TO_INDEX
        self.samples = samples
        self.augment = augment
        self.label_to_index = LABEL_TO_INDEX
        self.cache: Dict[int, np.ndarray] = {}

    def __len__(self) -> int:
        return len(self.samples)

    def prewarm(self, desc: str = "dataset") -> None:
        """Pre-compute clean log-Mel spectrograms into RAM."""
        import time
        from ser.preprocessing import preprocess_file, N_MELS, TARGET_FRAMES
        logger.info(f"Pre-caching {len(self.samples)} spectrograms for {desc} split...")
        t0 = time.time()
        for idx in range(len(self.samples)):
            if idx not in self.cache:
                wav_path, _, _ = self.samples[idx]
                try:
                    spec = preprocess_file(wav_path, augment=False)
                except Exception as e:
                    logger.warning(f"  Error loading {wav_path.name}: {e} - using zeros")
                    spec = np.zeros((N_MELS, TARGET_FRAMES), dtype=np.float32)
                self.cache[idx] = spec
        logger.info(f"  Cached {len(self.samples)} items in {time.time() - t0:.1f}s")

    def __getitem__(self, idx: int):
        import torch
        from ser.preprocessing import preprocess_file, apply_spec_augment, N_MELS, TARGET_FRAMES

        wav_path, label, _ = self.samples[idx]
        label_idx = self.label_to_index[label]

        if idx in self.cache:
            spec = self.cache[idx]
        else:
            try:
                spec = preprocess_file(wav_path, augment=False)
            except Exception as e:
                logger.warning(f"  Error loading {wav_path.name}: {e} - using zeros")
                spec = np.zeros((N_MELS, TARGET_FRAMES), dtype=np.float32)
            self.cache[idx] = spec

        # Apply augmentation on-the-fly during training
        if self.augment:
            spec = apply_spec_augment(spec)

        spec_tensor = torch.from_numpy(spec).unsqueeze(0)
        return spec_tensor, torch.tensor(label_idx, dtype=torch.long)


def make_dataloader(
    samples: List,
    batch_size: int,
    augment: bool = False,
    shuffle: bool = True,
    num_workers: int = 0,
    desc: str = "dataset",
) -> Tuple[DataLoader, RAVDESSDataset]:
    """Build a DataLoader and pre-warm its spectrogram cache."""
    dataset = RAVDESSDataset(samples, augment=augment)
    dataset.prewarm(desc=desc)
    loader = DataLoader(
        dataset,
        batch_size=batch_size,
        shuffle=shuffle,
        num_workers=num_workers,
        pin_memory=torch.cuda.is_available(),
        drop_last=False,
    )
    return loader, dataset


# ---------------------------------------------------------------------------
# Training and evaluation
# ---------------------------------------------------------------------------
def train_one_epoch(model, loader, optimizer, criterion, device, scaler=None) -> Tuple[float, float]:
    import torch

    model.train()
    total_loss = 0.0
    correct = 0
    total = 0

    for specs, labels in loader:
        specs  = specs.to(device, non_blocking=True)
        labels = labels.to(device, non_blocking=True)

        optimizer.zero_grad(set_to_none=True)

        if scaler is not None:
            from torch.cuda.amp import autocast
            with autocast():
                logits = model(specs)
                loss = criterion(logits, labels)
            scaler.scale(loss).backward()
            scaler.unscale_(optimizer)
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(optimizer)
            scaler.update()
        else:
            logits = model(specs)
            loss = criterion(logits, labels)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()

        total_loss += loss.item() * specs.size(0)
        preds = logits.argmax(dim=1)
        correct += (preds == labels).sum().item()
        total += specs.size(0)

    return total_loss / total, correct / total


@torch.no_grad()
def evaluate(model, loader, criterion, device) -> Tuple[float, float, list, list]:
    import torch

    model.eval()
    total_loss = 0.0
    correct = 0
    total = 0
    all_preds: list = []
    all_labels: list = []

    for specs, labels in loader:
        specs  = specs.to(device, non_blocking=True)
        labels = labels.to(device, non_blocking=True)

        logits = model(specs)
        loss = criterion(logits, labels)

        total_loss += loss.item() * specs.size(0)
        preds = logits.argmax(dim=1)
        correct += (preds == labels).sum().item()
        total += specs.size(0)
        all_preds.extend(preds.cpu().tolist())
        all_labels.extend(labels.cpu().tolist())

    return total_loss / total, correct / total, all_preds, all_labels


# ---------------------------------------------------------------------------
# Plotting utilities
# ---------------------------------------------------------------------------
def plot_training_curves(
    train_losses: list, val_losses: list,
    train_accs: list, val_accs: list,
    save_path: Path,
) -> None:
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt

        epochs = range(1, len(train_losses) + 1)
        fig, axes = plt.subplots(1, 2, figsize=(12, 5))

        axes[0].plot(epochs, train_losses, "b-o", label="Train", markersize=4)
        axes[0].plot(epochs, val_losses, "r-o", label="Val", markersize=4)
        axes[0].set_title("Loss per Epoch")
        axes[0].set_xlabel("Epoch")
        axes[0].set_ylabel("Cross-Entropy Loss")
        axes[0].legend()
        axes[0].grid(alpha=0.3)

        axes[1].plot(epochs, [a * 100 for a in train_accs], "b-o", label="Train", markersize=4)
        axes[1].plot(epochs, [a * 100 for a in val_accs], "r-o", label="Val", markersize=4)
        axes[1].set_title("Accuracy per Epoch")
        axes[1].set_xlabel("Epoch")
        axes[1].set_ylabel("Accuracy (%)")
        axes[1].legend()
        axes[1].grid(alpha=0.3)

        plt.tight_layout()
        plt.savefig(save_path, dpi=150, bbox_inches="tight")
        plt.close(fig)
        logger.info(f"Training curves saved -> {save_path}")
    except Exception as e:
        logger.warning(f"Could not save training curves: {e}")


def plot_confusion_matrix(
    all_labels: list, all_preds: list,
    class_names: list, save_path: Path,
) -> None:
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        import seaborn as sns
        from sklearn.metrics import confusion_matrix

        cm = confusion_matrix(all_labels, all_preds)
        cm_norm = cm.astype(float) / cm.sum(axis=1, keepdims=True)

        fig, ax = plt.subplots(figsize=(10, 8))
        sns.heatmap(
            cm_norm,
            annot=True,
            fmt=".2f",
            cmap="Blues",
            xticklabels=class_names,
            yticklabels=class_names,
            ax=ax,
            vmin=0.0,
            vmax=1.0,
        )
        ax.set_title("Confusion Matrix (Normalised) - Test Set")
        ax.set_ylabel("True Label")
        ax.set_xlabel("Predicted Label")
        plt.xticks(rotation=45, ha="right")
        plt.tight_layout()
        plt.savefig(save_path, dpi=150, bbox_inches="tight")
        plt.close(fig)
        logger.info(f"Confusion matrix saved -> {save_path}")
    except Exception as e:
        logger.warning(f"Could not save confusion matrix: {e}")


def save_classification_report(
    all_labels: list, all_preds: list,
    class_names: list, save_path: Path,
) -> str:
    from sklearn.metrics import classification_report
    report = classification_report(
        all_labels, all_preds,
        target_names=class_names,
        digits=4,
        zero_division=0,
    )
    save_path.write_text(report, encoding="utf-8")
    logger.info(f"Classification report saved -> {save_path}")
    return report


# ---------------------------------------------------------------------------
# Main training entry point
# ---------------------------------------------------------------------------
def main() -> None:
    parser = argparse.ArgumentParser(
        description="Train RAVDESS Speech Emotion Recognition CNN"
    )
    parser.add_argument(
        "--dataset-root",
        type=str,
        default=None,
        help="Path to the inner Actor_01..Actor_24 parent folder",
    )
    parser.add_argument("--epochs",     type=int,   default=40,    help="Max training epochs (default: 40)")
    parser.add_argument("--batch-size", type=int,   default=32,    help="Batch size (default: 32)")
    parser.add_argument("--lr",         type=float, default=7e-4,  help="Initial learning rate (default: 0.0007)")
    parser.add_argument("--patience",   type=int,   default=12,    help="Early stopping patience (default: 12)")
    parser.add_argument("--workers",    type=int,   default=0,     help="DataLoader num_workers (default: 0)")
    args = parser.parse_args()

    set_seed(SEED)

    # --- Imports that require PyTorch ---
    import torch
    import torch.nn as nn
    from torch.optim import AdamW
    from torch.optim.lr_scheduler import ReduceLROnPlateau

    from ser.labels import ORDERED_LABELS
    from ser.model import build_model, count_parameters
    from ser.preprocessing import N_MELS, TARGET_FRAMES, SAMPLE_RATE, N_FFT, HOP_LENGTH, N_MELS

    logger.info("=" * 60)
    logger.info("VoxText Speech Emotion Recognition — Training")
    logger.info("=" * 60)
    logger.info(f"PyTorch version : {torch.__version__}")

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    logger.info(f"Device          : {device}")
    logger.info(f"Epochs          : {args.epochs}")
    logger.info(f"Batch size      : {args.batch_size}")
    logger.info(f"Learning rate   : {args.lr}")
    logger.info(f"Early stopping  : patience={args.patience}")

    # --- Dataset ---
    dataset_root = find_dataset_root(args.dataset_root)
    logger.info(f"\nDataset root    : {dataset_root}")

    samples = collect_samples(dataset_root)
    if len(samples) == 0:
        logger.error("No valid audio files found. Aborting.")
        sys.exit(1)

    train_samples, val_samples, test_samples = split_samples(samples)
    if len(train_samples) == 0:
        logger.error("Training split is empty. Aborting.")
        sys.exit(1)

    train_loader, _ = make_dataloader(train_samples, args.batch_size, augment=True,  shuffle=True,  num_workers=args.workers, desc="train")
    val_loader, _   = make_dataloader(val_samples,   args.batch_size, augment=False, shuffle=False, num_workers=args.workers, desc="val")
    test_loader, _  = make_dataloader(test_samples,  args.batch_size, augment=False, shuffle=False, num_workers=args.workers, desc="test")

    # --- Model ---
    model = build_model().to(device)
    logger.info(f"\nModel parameters: {count_parameters(model):,}")

    # --- Loss — apply class weight to compensate Neutral having fewer samples ---
    class_counts = [0] * len(ORDERED_LABELS)
    for _, label, _ in train_samples:
        class_counts[ORDERED_LABELS.index(label)] += 1

    total_train = sum(class_counts)
    class_weights = torch.tensor(
        [total_train / (len(ORDERED_LABELS) * max(c, 1)) for c in class_counts],
        dtype=torch.float32,
    ).to(device)
    criterion = nn.CrossEntropyLoss(weight=class_weights)

    # --- Optimizer & scheduler ---
    optimizer = AdamW(model.parameters(), lr=args.lr, weight_decay=1e-4)
    scheduler = ReduceLROnPlateau(optimizer, mode="min", factor=0.5, patience=4)

    # Mixed precision (only on CUDA)
    scaler = torch.cuda.amp.GradScaler() if device.type == "cuda" else None

    # --- Training loop ---
    best_val_loss = float("inf")
    best_val_acc  = 0.0
    patience_counter = 0
    train_losses, val_losses = [], []
    train_accs,   val_accs   = [], []

    logger.info("\n--- Training ---")
    t_train_start = time.time()

    for epoch in range(1, args.epochs + 1):
        t0 = time.time()
        train_loss, train_acc = train_one_epoch(model, train_loader, optimizer, criterion, device, scaler)
        val_loss,   val_acc, _, _ = evaluate(model, val_loader, criterion, device)

        scheduler.step(val_loss)
        elapsed = time.time() - t0

        train_losses.append(train_loss)
        val_losses.append(val_loss)
        train_accs.append(train_acc)
        val_accs.append(val_acc)

        logger.info(
            f"Epoch {epoch:3d}/{args.epochs} | "
            f"train_loss={train_loss:.4f} acc={train_acc*100:.1f}% | "
            f"val_loss={val_loss:.4f} acc={val_acc*100:.1f}% | "
            f"{elapsed:.1f}s"
        )

        improved = False
        if val_loss < best_val_loss:
            best_val_loss = val_loss
            improved = True
        if val_acc > best_val_acc:
            best_val_acc = val_acc
            improved = True

        if improved:
            patience_counter = 0
            torch.save(model.state_dict(), BEST_CHECKPOINT)
            logger.info(f"  [OK] New best checkpoint saved (val_acc={val_acc*100:.1f}%, val_loss={val_loss:.4f})")
        else:
            patience_counter += 1
            if patience_counter >= args.patience:
                logger.info(f"\nEarly stopping triggered after {epoch} epochs (patience={args.patience})")
                break

    total_time = time.time() - t_train_start
    logger.info(f"\nTraining complete in {total_time/60:.1f} min")
    logger.info(f"Best val_loss={best_val_loss:.4f} | best_val_acc={best_val_acc*100:.1f}%")

    # --- Test evaluation (load best checkpoint) ---
    logger.info("\n--- Test Evaluation (held-out actors 23-24) ---")
    model.load_state_dict(torch.load(BEST_CHECKPOINT, map_location=device))

    test_loss, test_acc, all_preds, all_labels = evaluate(model, test_loader, criterion, device)
    logger.info(f"Test loss : {test_loss:.4f}")
    logger.info(f"Test acc  : {test_acc*100:.2f}%")

    report = save_classification_report(all_labels, all_preds, ORDERED_LABELS, REPORT_FILE)
    logger.info(f"\nClassification report:\n{report}")

    # Macro F1
    from sklearn.metrics import f1_score
    macro_f1 = f1_score(all_labels, all_preds, average="macro", zero_division=0)
    logger.info(f"Macro F1  : {macro_f1:.4f}")

    # --- Artifacts ---
    plot_training_curves(train_losses, val_losses, train_accs, val_accs, CURVES_FILE)
    plot_confusion_matrix(all_labels, all_preds, ORDERED_LABELS, CM_FILE)

    # --- Save metadata ---
    from ser.preprocessing import SAMPLE_RATE, N_FFT, HOP_LENGTH, N_MELS, TARGET_FRAMES, FMIN, FMAX, TOP_DB
    from ser.labels import LABEL_TO_INDEX

    metadata = {
        "model_class":      "SERModel",
        "num_classes":      len(ORDERED_LABELS),
        "label_to_index":   LABEL_TO_INDEX,
        "ordered_labels":   ORDERED_LABELS,
        "preprocessing": {
            "sample_rate":    SAMPLE_RATE,
            "n_fft":          N_FFT,
            "hop_length":     HOP_LENGTH,
            "n_mels":         N_MELS,
            "target_frames":  TARGET_FRAMES,
            "fmin":           FMIN,
            "fmax":           FMAX,
            "top_db":         TOP_DB,
        },
        "training": {
            "dataset_root":   str(dataset_root),
            "train_actors":   TRAIN_ACTORS,
            "val_actors":     VAL_ACTORS,
            "test_actors":    TEST_ACTORS,
            "epochs_run":     len(train_losses),
            "best_val_loss":  round(best_val_loss, 6),
            "best_val_acc":   round(best_val_acc,  6),
            "test_loss":      round(test_loss,      6),
            "test_acc":       round(test_acc,       6),
            "macro_f1":       round(macro_f1,       6),
            "batch_size":     args.batch_size,
            "lr":             args.lr,
            "patience":       args.patience,
            "seed":           SEED,
        },
        "checkpoint": str(BEST_CHECKPOINT),
    }

    METADATA_FILE.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    logger.info(f"\nMetadata saved -> {METADATA_FILE}")
    logger.info(f"Checkpoint      -> {BEST_CHECKPOINT}")

    logger.info("\n" + "=" * 60)
    logger.info("TRAINING COMPLETE")
    logger.info(f"  Test accuracy : {test_acc*100:.2f}%")
    logger.info(f"  Macro F1      : {macro_f1*100:.2f}%")
    logger.info(f"  Checkpoint    : {BEST_CHECKPOINT}")
    logger.info("=" * 60)


if __name__ == "__main__":
    main()

