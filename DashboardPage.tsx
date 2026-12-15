import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Mic,
  Upload,
  History as HistoryIcon,
  PlusCircle,
  Clock,
  FileText,
  Calendar,
  Layers,
  MoreVertical,
  ExternalLink,
  Edit2,
  Trash2,
  Download,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';
import type { DashboardStats, TranscriptionListItem, TranscriptionListResponse } from '../../types';
import { Modal } from '../../components/ui/Modal';

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [recentProjects, setRecentProjects] = useState<TranscriptionListItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Rename modal state
  const [renameItem, setRenameItem] = useState<TranscriptionListItem | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [renameLoading, setRenameLoading] = useState(false);

  // Delete modal state
  const [deleteItem, setDeleteItem] = useState<TranscriptionListItem | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Active dropdown
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      const [statsRes, listRes] = await Promise.all([
        api.get<DashboardStats>('/transcriptions/stats'),
        api.get<TranscriptionListResponse>('/transcriptions?limit=5&sort=newest'),
      ]);
      setStats(statsRes.data);
      setRecentProjects(listRes.data.items);
    } catch (err) {
      toast.error('Failed to load dashboard statistics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const formatDuration = (seconds: number | null) => {
    if (!seconds) return '00:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    if (mins >= 60) {
      const hours = Math.floor(mins / 60);
      const remMins = mins % 60;
      return `${hours}h ${remMins}m`;
    }
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const handleOpenRename = (item: TranscriptionListItem) => {
    setRenameItem(item);
    setNewTitle(item.title);
    setActiveMenuId(null);
  };

  const handleConfirmRename = async () => {
    if (!renameItem || !newTitle.trim()) return;
    try {
      setRenameLoading(true);
      await api.patch(`/transcriptions/${renameItem.id}`, { title: newTitle.trim() });
      toast.success('Project renamed successfully.');
      setRecentProjects((prev) =>
        prev.map((p) => (p.id === renameItem.id ? { ...p, title: newTitle.trim() } : p))
      );
      setRenameItem(null);
    } catch {
      toast.error('Failed to rename project.');
    } finally {
      setRenameLoading(false);
    }
  };

  const handleOpenDelete = (item: TranscriptionListItem) => {
    setDeleteItem(item);
    setActiveMenuId(null);
  };

  const handleConfirmDelete = async () => {
    if (!deleteItem) return;
    try {
      setDeleteLoading(true);
      await api.delete(`/transcriptions/${deleteItem.id}`);
      toast.success('Project and associated audio deleted.');
      setRecentProjects((prev) => prev.filter((p) => p.id !== deleteItem.id));
      setDeleteItem(null);
      // Refresh stats
      const statsRes = await api.get<DashboardStats>('/transcriptions/stats');
      setStats(statsRes.data);
    } catch {
      toast.error('Failed to delete project.');
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleDownload = (id: string, format: string) => {
    window.open(`/api/v1/transcriptions/${id}/download?format=${format}`, '_blank');
    setActiveMenuId(null);
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Welcome Banner */}
      <div className="p-6 sm:p-8 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-500/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="space-y-1">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Welcome back, {user?.full_name?.split(' ')[0] || 'there'}!
          </h2>
          <p className="text-blue-100 text-sm max-w-xl">
            Start a new voice recording or upload an audio file to transcribe with local AI neural models.
          </p>
        </div>
        <Link
          to="/app/new"
          className="px-5 py-3 rounded-xl bg-white text-blue-600 hover:bg-blue-50 font-semibold text-sm shadow-sm transition-all flex items-center gap-2 flex-shrink-0"
        >
          <PlusCircle className="w-5 h-5" />
          <span>New Transcription</span>
        </Link>
      </div>

      {/* Real Statistics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Transcriptions */}
        <div className="p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center flex-shrink-0">
            <Layers className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Transcripts</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
              {loading ? '-' : stats?.total_transcriptions || 0}
            </p>
          </div>
        </div>

        {/* Processed Duration */}
        <div className="p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Audio Processed</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
              {loading ? '-' : formatDuration(stats?.total_duration_seconds || 0)}
            </p>
          </div>
        </div>

        {/* Recent Count */}
        <div className="p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center flex-shrink-0">
            <Calendar className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Past 7 Days</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
              {loading ? '-' : stats?.recent_count || 0}
            </p>
          </div>
        </div>

        {/* Total Words */}
        <div className="p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Words</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
              {loading ? '-' : (stats?.total_words || 0).toLocaleString()}
            </p>
          </div>
        </div>
      </div>

      {/* Quick Action Cards (3) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          to="/app/new?mode=record"
          className="p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm hover:border-blue-500/50 hover:shadow-md transition-all group flex items-start gap-4"
        >
          <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center group-hover:scale-105 transition-transform flex-shrink-0">
            <Mic className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 transition-colors">
              Record Speech
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Capture voice directly via microphone with waveform preview.
            </p>
          </div>
        </Link>

        <Link
          to="/app/new?mode=upload"
          className="p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm hover:border-indigo-500/50 hover:shadow-md transition-all group flex items-start gap-4"
        >
          <div className="w-12 h-12 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center group-hover:scale-105 transition-transform flex-shrink-0">
            <Upload className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white group-hover:text-indigo-600 transition-colors">
              Upload Audio
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Import existing WAV, MP3, M4A, or FLAC recordings.
            </p>
          </div>
        </Link>

        <Link
          to="/app/history"
          className="p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm hover:border-emerald-500/50 hover:shadow-md transition-all group flex items-start gap-4"
        >
          <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center group-hover:scale-105 transition-transform flex-shrink-0">
            <HistoryIcon className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white group-hover:text-emerald-600 transition-colors">
              View All History
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Search, filter, and export all past transcription projects.
            </p>
          </div>
        </Link>
      </div>

      {/* Recent Transcriptions Table */}
      <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-semibold text-slate-900 dark:text-white text-base">
            Recent Transcriptions
          </h3>
          <Link
            to="/app/history"
            className="text-xs font-medium text-blue-600 hover:text-blue-500 flex items-center gap-1"
          >
            <span>View All</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="p-12 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
            <span className="text-sm">Loading recent projects...</span>
          </div>
        ) : recentProjects.length === 0 ? (
          <div className="p-12 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 mx-auto flex items-center justify-center">
              <FileText className="w-7 h-7" />
            </div>
            <div>
              <h4 className="text-base font-semibold text-slate-900 dark:text-white">
                No transcriptions yet
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                Record or upload your first audio file to start creating intelligent transcripts.
              </p>
            </div>
            <Link
              to="/app/new"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-sm transition-all"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Create Your First Transcript</span>
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 text-xs uppercase font-medium border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">Title</th>
                  <th className="py-3 px-4">Duration</th>
                  <th className="py-3 px-4">Language</th>
                  <th className="py-3 px-4">Words</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentProjects.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white">
                      <Link
                        to={`/app/transcription/${item.id}`}
                        className="hover:text-blue-600 transition-colors block truncate max-w-xs"
                      >
                        {item.title}
                      </Link>
                      <span className="text-[11px] text-slate-400 block truncate max-w-xs font-normal">
                        {item.original_filename}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-400 text-xs">
                      {formatDuration(item.audio_duration_seconds)}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-400 text-xs capitalize">
                      {item.detected_language || item.selected_language}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-400 text-xs">
                      {item.word_count}
                    </td>
                    <td className="py-3.5 px-4">
                      {item.status === 'completed' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Completed</span>
                        </span>
                      )}
                      {item.status === 'processing' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 animate-pulse">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Processing</span>
                        </span>
                      )}
                      {item.status === 'queued' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400">
                          <span>Queued</span>
                        </span>
                      )}
                      {item.status === 'failed' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400">
                          <AlertCircle className="w-3 h-3" />
                          <span>Failed</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right relative">
                      <button
                        onClick={() => setActiveMenuId(activeMenuId === item.id ? null : item.id)}
                        className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                        aria-label="Actions menu"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>

                      {activeMenuId === item.id && (
                        <div className="absolute right-4 top-10 w-44 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl py-1 z-30 text-left text-xs font-medium animate-in fade-in zoom-in-95">
                          <button
                            onClick={() => navigate(`/app/transcription/${item.id}`)}
                            className="w-full px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Open Editor</span>
                          </button>
                          <button
                            onClick={() => handleOpenRename(item)}
                            className="w-full px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>Rename</span>
                          </button>
                          <button
                            onClick={() => handleDownload(item.id, 'txt')}
                            className="w-full px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download TXT</span>
                          </button>
                          <button
                            onClick={() => handleOpenDelete(item)}
                            className="w-full px-3.5 py-2 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2 text-rose-600 dark:text-rose-400 border-t border-slate-100 dark:border-slate-800"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Rename Dialog Modal */}
      {renameItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
              Rename Project
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Enter a new project title for this transcription.
            </p>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="mt-4 w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              autoFocus
            />
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setRenameItem(null)}
                className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmRename}
                disabled={renameLoading || !newTitle.trim()}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-sm disabled:opacity-50"
              >
                {renameLoading ? 'Saving...' : 'Save Title'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!deleteItem}
        onClose={() => setDeleteItem(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Transcription Project"
        description={`Are you sure you want to delete "${deleteItem?.title}"? This will permanently delete the transcript and remove the stored audio file.`}
        confirmText="Delete Project"
        variant="danger"
        loading={deleteLoading}
      />
    </div>
  );
};
