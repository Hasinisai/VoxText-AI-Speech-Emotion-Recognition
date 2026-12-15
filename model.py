"""
CNN architecture for Speech Emotion Recognition.

Input shape:  (batch, 1, N_MELS, TARGET_FRAMES) = (B, 1, 128, 200)
Output shape: (batch, NUM_CLASSES) = (B, 8) — raw logits (no softmax)
"""

from __future__ import annotations

import torch
import torch.nn as nn
from ser.labels import NUM_CLASSES
from ser.preprocessing import N_MELS, TARGET_FRAMES


class ConvBlock(nn.Module):
    """Conv2D -> BatchNorm -> LeakyReLU -> MaxPool2D -> Dropout2d."""

    def __init__(
        self,
        in_channels: int,
        out_channels: int,
        kernel_size: int = 3,
        pool_size: int = 2,
        dropout: float = 0.15,
    ):
        super().__init__()
        self.block = nn.Sequential(
            nn.Conv2d(in_channels, out_channels, kernel_size=kernel_size, padding=kernel_size // 2, bias=False),
            nn.BatchNorm2d(out_channels),
            nn.LeakyReLU(negative_slope=0.1, inplace=True),
            nn.MaxPool2d(kernel_size=pool_size, stride=pool_size),
            nn.Dropout2d(p=dropout),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.block(x)


class SERModel(nn.Module):
    """
    4-Block 2D CNN with spatiotemporal pooling for 8-class speech emotion classification.

    Architecture:
        ConvBlock(1   -> 32)  — (B, 32,  64, 100)
        ConvBlock(32  -> 64)  — (B, 64,  32, 50)
        ConvBlock(64  -> 128) — (B, 128, 16, 25)
        ConvBlock(128 -> 256) — (B, 256, 8,  12)
        AdaptiveAvgPool2d((2, 4)) — retains low/high frequency + 4 temporal quadrants
        FC(2048 -> 128) + BatchNorm1d + LeakyReLU + Dropout(0.3)
        FC(128 -> 8) — raw logits
    """

    def __init__(self, num_classes: int = NUM_CLASSES, dropout_fc: float = 0.3):
        super().__init__()

        self.features = nn.Sequential(
            ConvBlock(1, 32, kernel_size=3, pool_size=2, dropout=0.10),
            ConvBlock(32, 64, kernel_size=3, pool_size=2, dropout=0.15),
            ConvBlock(64, 128, kernel_size=3, pool_size=2, dropout=0.15),
            ConvBlock(128, 256, kernel_size=3, pool_size=2, dropout=0.20),
        )

        # Spatiotemporal pool: (B, 256, 2, 4)
        self.pool = nn.AdaptiveAvgPool2d((2, 4))

        self.classifier = nn.Sequential(
            nn.Flatten(),
            nn.Linear(256 * 2 * 4, 128),
            nn.BatchNorm1d(128),
            nn.LeakyReLU(negative_slope=0.1, inplace=True),
            nn.Dropout(p=dropout_fc),
            nn.Linear(128, num_classes),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        """
        x: (B, 1, N_MELS, TARGET_FRAMES)
        returns: (B, num_classes) raw logits
        """
        feats = self.features(x)
        pooled = self.pool(feats)
        return self.classifier(pooled)


def build_model(num_classes: int = NUM_CLASSES) -> SERModel:
    """Factory function — returns a new untrained SERModel."""
    return SERModel(num_classes=num_classes)


def count_parameters(model: nn.Module) -> int:
    """Return the number of trainable parameters."""
    return sum(p.numel() for p in model.parameters() if p.requires_grad)
