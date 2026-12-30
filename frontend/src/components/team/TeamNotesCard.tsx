"use client";

import React, { useEffect, useState } from "react";
import { Check, Loader2, MessageSquare, Pencil, Send, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabase";

interface TeamNoteRow {
  id: string;
  team_id: string;
  author_id: string;
  author_email: string;
  author_name?: string | null;
  author_avatar_url?: string | null;
  body: string;
  created_at: string;
}

interface TeamProfileRow {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
}

interface TeamNotesCardProps {
  teamId: string | null;
  userId: string;
  userEmail: string;
  userName?: string | null;
  userAvatarUrl?: string | null;
}

function formatNoteTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function TeamNotesCard({ teamId, userId, userEmail, userName, userAvatarUrl }: TeamNotesCardProps) {
  const [notes, setNotes] = useState<TeamNoteRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, TeamProfileRow>>({});
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!teamId || !supabase) {
      setNotes([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);

    void Promise.all([
      supabase
        .from("team_notes")
        .select("id, team_id, author_id, author_email, author_name, author_avatar_url, body, created_at")
        .eq("team_id", teamId)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase.rpc("get_team_profiles", { p_team_id: teamId }),
    ]).then(([notesRes, profilesRes]) => {
      if (cancelled) return;
      if (notesRes.error) {
        setError(notesRes.error.message);
      } else {
        setNotes((notesRes.data || []) as TeamNoteRow[]);
      }
      if (!profilesRes.error && Array.isArray(profilesRes.data)) {
        const map: Record<string, TeamProfileRow> = {};
        for (const p of profilesRes.data as TeamProfileRow[]) {
          map[p.id] = p;
        }
        setProfilesById(map);
      }
      setLoading(false);
    });

    const channel = supabase
      .channel(`team-notes-${teamId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "team_notes",
          filter: `team_id=eq.${teamId}`,
        },
        (payload) => {
          const row = payload.new as TeamNoteRow;
          setNotes((prev) => (prev.some((n) => n.id === row.id) ? prev : [row, ...prev]));
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "team_notes",
          filter: `team_id=eq.${teamId}`,
        },
        (payload) => {
          const row = payload.new as TeamNoteRow;
          setNotes((prev) => prev.map((n) => (n.id === row.id ? row : n)));
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "team_notes",
          filter: `team_id=eq.${teamId}`,
        },
        (payload) => {
          const oldId = (payload.old as { id?: string }).id;
          if (oldId) setNotes((prev) => prev.filter((n) => n.id !== oldId));
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase?.removeChannel(channel);
    };
  }, [teamId]);

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || !teamId || !supabase || sending) return;
    setSending(true);
    setError(null);
    try {
      const { data, error: insErr } = await supabase
        .from("team_notes")
        .insert({
          team_id: teamId,
          author_id: userId,
          author_email: userEmail,
          author_name: userName || null,
          author_avatar_url: userAvatarUrl || null,
          body: trimmed,
        })
        .select("id, team_id, author_id, author_email, author_name, author_avatar_url, body, created_at")
        .single();
      if (insErr) throw insErr;
      setDraft("");
      if (data) {
        const row = data as TeamNoteRow;
        setNotes((prev) => (prev.some((n) => n.id === row.id) ? prev : [row, ...prev]));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post note.");
    } finally {
      setSending(false);
    }
  };

  const handleSaveEdit = async (id: string) => {
    const trimmed = editDraft.trim();
    if (!trimmed || !supabase || savingEdit) return;
    setSavingEdit(true);
    setError(null);
    const { data, error: updErr } = await supabase
      .from("team_notes")
      .update({ body: trimmed })
      .eq("id", id)
      .select("id, team_id, author_id, author_email, author_name, author_avatar_url, body, created_at")
      .single();
    setSavingEdit(false);
    if (updErr) {
      setError(updErr.message);
      return;
    }
    if (data) {
      const row = data as TeamNoteRow;
      setNotes((prev) => prev.map((n) => (n.id === row.id ? row : n)));
    }
    setEditingId(null);
    setEditDraft("");
  };

  const handleDelete = async (id: string) => {
    if (!supabase) return;
    setNotes((prev) => prev.filter((n) => n.id !== id));
    const { error: delErr } = await supabase.from("team_notes").delete().eq("id", id);
    if (delErr) {
      setError(delErr.message);
    }
  };

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#0d0d0d] p-6">
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#7ee85a]/10 text-[#7ee85a]">
            <MessageSquare className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-white">Team Notes</h2>
            <p className="text-[11px] text-white/45">Shared live with your team</p>
          </div>
        </div>
      </div>

      {/* Composer */}
      <form onSubmit={handleSend} className="flex items-end gap-2">
        <textarea
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void handleSend();
            }
          }}
          placeholder="Write a note for your team..."
          disabled={!teamId || sending}
          className="flex-1 resize-none rounded-lg border border-white/15 bg-[#141414] px-3 py-2 text-xs text-white placeholder:text-white/35 focus:border-[#7ee85a]/60 focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!teamId || !draft.trim() || sending}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#7ee85a] px-3.5 text-xs font-semibold text-[#000001] transition hover:bg-[#94f073] disabled:opacity-40"
        >
          {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          Post
        </button>
      </form>

      {error && (
        <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-[11px] text-rose-300">
          {error}
        </p>
      )}

      {/* Feed */}
      <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
        {loading ? (
          <div className="flex items-center justify-center py-8 text-xs text-white/40">
            <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
            Loading notes...
          </div>
        ) : notes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 py-8 text-center">
            <p className="text-xs text-white/45">No notes yet. Say hello to your team!</p>
          </div>
        ) : (
          notes.map((note) => {
            const prof = profilesById[note.author_id];
            const displayName =
              prof?.full_name || note.author_name || (note.author_id === userId ? userName : null) || note.author_email;
            const avatarUrl =
              prof?.avatar_url || note.author_avatar_url || (note.author_id === userId ? userAvatarUrl : null) || null;
            const initials = (displayName || "M").slice(0, 2).toUpperCase();
            const isMine = note.author_id === userId;
            return (
              <div
                key={note.id}
                className="group flex items-start justify-between gap-3 rounded-xl border border-white/10 bg-[#141414] px-3.5 py-2.5"
              >
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={displayName}
                      className="mt-0.5 h-7 w-7 shrink-0 rounded-full border border-white/15 object-cover"
                    />
                  ) : (
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#7ee85a]/15 text-[10px] font-bold text-[#7ee85a]">
                      {initials}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-xs font-semibold text-white">{displayName}</span>
                      <span className="text-[10px] text-white/40">{formatNoteTime(note.created_at)}</span>
                    </div>
                    {editingId === note.id ? (
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleSaveEdit(note.id);
                            } else if (e.key === "Escape") {
                              setEditingId(null);
                            }
                          }}
                          autoFocus
                          className="flex-1 rounded border border-white/20 bg-black/50 px-2 py-1 text-xs text-white focus:border-[#7ee85a]/60 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveEdit(note.id)}
                          disabled={savingEdit || !editDraft.trim()}
                          className="rounded bg-[#7ee85a] p-1 text-[#000001] hover:bg-[#94f073] disabled:opacity-40"
                          title="Save"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded border border-white/15 p-1 text-white/60 hover:bg-white/10"
                          title="Cancel"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-white/80">
                        {note.body}
                      </p>
                    )}
                  </div>
                </div>
                {isMine && editingId !== note.id && (
                  <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(note.id);
                        setEditDraft(note.body);
                      }}
                      className="rounded p-1 text-white/30 hover:bg-white/10 hover:text-[#7ee85a]"
                      title="Edit note"
                      aria-label="Edit note"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(note.id)}
                      className="rounded p-1 text-white/30 hover:bg-white/10 hover:text-rose-400"
                      title="Delete note"
                      aria-label="Delete note"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
