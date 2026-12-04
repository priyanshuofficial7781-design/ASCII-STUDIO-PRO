import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { FolderOpen, Search, Star, Trash2, Copy, Edit2, ArrowRight, Plus, Sparkles, X, Check } from 'lucide-react';
import type { Project } from '../types/models';

interface MyProjectsProps {
  onOpenEditor: (project: Project) => void;
  onOpenUpload: () => void;
  onBack: () => void;
}

export const MyProjects: React.FC<MyProjectsProps> = ({ onOpenEditor, onOpenUpload, onBack }) => {
  const { projects, deleteProject, toggleFavorite, duplicateProject, renameProject, setActiveProject } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [filterFav, setFilterFav] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const filteredProjects = projects.filter((p) => {
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesFav = filterFav ? p.favorite : true;
    return matchesSearch && matchesFav;
  });

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#07090D] py-12 px-6">
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              My Projects Dashboard
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Manage, organize, and reopen your ASCII Studio creations.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={onOpenUpload}
              className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/25 hover:bg-blue-700 transition"
            >
              <Plus className="w-4 h-4" /> New Artwork
            </button>
            <button
              onClick={onBack}
              className="rounded-xl glass-surface px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800 transition"
            >
              Back
            </button>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="flex flex-col sm:flex-row items-center gap-4 mb-8">
          <div className="relative flex-1 w-full">
            <Search className="absolute left-4 top-3.5 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects..."
              className="w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 pl-11 pr-4 py-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 shadow-sm"
            />
          </div>
          <button
            onClick={() => setFilterFav(!filterFav)}
            className={`flex items-center gap-2 px-5 py-3 rounded-2xl text-sm font-semibold transition border ${
              filterFav
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400'
                : 'glass-surface border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Star className={`w-4 h-4 ${filterFav ? 'fill-amber-500 text-amber-500' : ''}`} />
            Favorites ({projects.filter((p) => p.favorite).length})
          </button>
        </div>

        {filteredProjects.length === 0 ? (
          <div className="text-center py-20 rounded-3xl glass-panel border border-slate-200 dark:border-slate-800">
            <FolderOpen className="w-12 h-12 mx-auto text-slate-400 mb-4" />
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">No projects found</h3>
            <p className="mt-1 text-sm text-slate-500 max-w-sm mx-auto mb-6">
              {searchQuery ? 'Try adjusting your search query.' : 'Upload your first image to begin building ASCII artwork.'}
            </p>
            <button
              onClick={onOpenUpload}
              className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-lg hover:bg-blue-700 transition"
            >
              Upload Image
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProjects.map((project) => (
              <div
                key={project.id}
                className="group rounded-3xl glass-panel p-5 border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 transition-all duration-200 shadow-xl flex flex-col justify-between"
              >
                <div>
                  <div className="relative aspect-[4/3] rounded-2xl bg-slate-950 overflow-hidden mb-4 border border-slate-800">
                    {project.sourceImageDataUrl ? (
                      <img
                        src={project.sourceImageDataUrl}
                        alt={project.name}
                        className="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs font-mono text-slate-500">
                        ASCII PREVIEW
                      </div>
                    )}
                    <button
                      onClick={() => toggleFavorite(project.id)}
                      className="absolute top-3 right-3 p-2 rounded-xl bg-black/60 backdrop-blur-md text-white hover:bg-black transition"
                    >
                      <Star className={`w-4 h-4 ${project.favorite ? 'fill-amber-400 text-amber-400' : 'text-white'}`} />
                    </button>
                  </div>

                  {editingId === project.id ? (
                    <div className="flex items-center gap-2 mb-2">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="flex-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-blue-500 px-3 py-1.5 text-sm text-slate-900 dark:text-white focus:outline-none"
                      />
                      <button
                        onClick={() => {
                          if (editName.trim()) renameProject(project.id, editName.trim());
                          setEditingId(null);
                        }}
                        className="p-1.5 rounded-xl bg-blue-600 text-white"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between mb-1">
                      <h3 className="font-bold text-slate-900 dark:text-white text-base truncate">
                        {project.name}
                      </h3>
                      <button
                        onClick={() => {
                          setEditingId(project.id);
                          setEditName(project.name);
                        }}
                        className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-slate-900 dark:hover:text-white transition"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <p className="text-xs text-slate-400">
                    Updated {new Date(project.updatedAt).toLocaleDateString()}
                  </p>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => duplicateProject(project.id)}
                      className="p-2 rounded-xl text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-slate-800 transition"
                      title="Duplicate Project"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => deleteProject(project.id)}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition"
                      title="Delete Project"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <button
                    onClick={() => {
                      setActiveProject(project);
                      onOpenEditor(project);
                    }}
                    className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-md hover:bg-blue-700 transition"
                  >
                    Open Studio <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
