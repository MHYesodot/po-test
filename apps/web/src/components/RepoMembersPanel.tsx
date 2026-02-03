"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { toast } from "@/lib/toast";

type GrantRole = "OWNER" | "ADMIN" | "MAINTAINER" | "WRITE" | "READ";

type Grant = {
  userId: string;
  userHandle: string | null;
  role: GrantRole;
};

type GrantsResponse = {
  grants: Grant[];
};

const ROLE_OPTIONS: GrantRole[] = ["READ", "WRITE", "MAINTAINER", "ADMIN", "OWNER"];

function describeRole(role: GrantRole): string {
  switch (role) {
    case "READ":
      return "Can clone/fetch.";
    case "WRITE":
      return "Can push to the repo.";
    case "MAINTAINER":
      return "Write access plus maintenance capabilities.";
    case "ADMIN":
      return "Can manage members and roles.";
    case "OWNER":
      return "Full control.";
    default:
      return "";
  }
}

export function RepoMembersPanel({ repoId }: { repoId: string }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [grants, setGrants] = useState<Grant[]>([]);

  const [roleEdits, setRoleEdits] = useState<Record<string, GrantRole>>({});

  const [newUsername, setNewUsername] = useState("");
  const [newRole, setNewRole] = useState<GrantRole>("READ");
  const [saving, setSaving] = useState(false);

  const owners = useMemo(() => grants.filter((g) => g.role === "OWNER"), [grants]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const url = new URL("/api/git-hosting/grants", window.location.origin);
      url.searchParams.set("repoId", repoId);
      const res = await fetch(url.toString(), { method: "GET" });
      const text = await res.text();
      if (!res.ok) {
        let reason = text;
        try {
          const parsed = JSON.parse(text) as { error?: string; details?: string };
          reason = parsed.details || parsed.error || text;
        } catch {
          // ignore
        }
        throw new Error(reason || `HTTP ${res.status}`);
      }
      const data = JSON.parse(text) as GrantsResponse;
      setGrants(data.grants ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [repoId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function addOrUpdate() {
    const userHandle = newUsername.trim();
    if (!userHandle) return;

    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/git-hosting/grants", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ repoId, userHandle, role: newRole }),
      });
      const text = await res.text();
      if (!res.ok) {
        let reason = text;
        try {
          const parsed = JSON.parse(text) as { error?: string; details?: string };
          reason = parsed.details || parsed.error || text;
        } catch {
          // ignore
        }
        throw new Error(reason || `HTTP ${res.status}`);
      }
      setNewUsername("");
      await refresh();
      toast("Member added/updated", "success");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast(msg || "Failed to add member", "error");
    } finally {
      setSaving(false);
    }
  }

  async function saveRole(userId: string, role: GrantRole) {
    // Safety: never allow demoting the last OWNER.
    const current = grants.find((g) => g.userId === userId);
    if (current?.role === "OWNER" && owners.length <= 1 && role !== "OWNER") {
      const msg = "Cannot demote the last OWNER";
      setError(msg);
      toast(msg, "error");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/git-hosting/grants", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ repoId, userId, role }),
      });
      const text = await res.text();
      if (!res.ok) {
        let reason = text;
        try {
          const parsed = JSON.parse(text) as { error?: string; details?: string };
          reason = parsed.details || parsed.error || text;
        } catch {
          // ignore
        }
        throw new Error(reason || `HTTP ${res.status}`);
      }
      setRoleEdits((prev) => {
        const next = { ...prev };
        delete next[userId];
        return next;
      });
      await refresh();
      toast("Role updated", "success");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast(msg || "Failed to update role", "error");
    } finally {
      setSaving(false);
    }
  }

  async function removeGrant(userId: string) {
    const ok = window.confirm("Remove this member’s access?");
    if (!ok) return;

    setSaving(true);
    setError(null);
    try {
      const url = new URL("/api/git-hosting/grants", window.location.origin);
      url.searchParams.set("repoId", repoId);
      url.searchParams.set("userId", userId);
      const res = await fetch(url.toString(), { method: "DELETE" });
      const text = await res.text();
      if (!res.ok) {
        let reason = text;
        try {
          const parsed = JSON.parse(text) as { error?: string; details?: string };
          reason = parsed.details || parsed.error || text;
        } catch {
          // ignore
        }
        throw new Error(reason || `HTTP ${res.status}`);
      }
      await refresh();
      toast("Member removed", "success");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast(msg || "Failed to remove member", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="ui-card-padded">
        <div className="font-semibold">Add member</div>
        <div className="mt-2 text-sm text-muted-foreground">Invite by username and assign a role.</div>

        <form
          className="mt-4 grid gap-3 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            void addOrUpdate();
          }}
        >
          <label className="text-sm">
            Username
            <input
              className="ui-input"
              placeholder="e.g. michael"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              disabled={saving}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
            />
          </label>

          <label className="text-sm">
            Role
            <select className="ui-select" value={newRole} onChange={(e) => setNewRole(e.target.value as GrantRole)} disabled={saving}>
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <div className="mt-1 text-xs text-muted-foreground">{describeRole(newRole)}</div>
          </label>

          <div className="flex items-end">
            <button className="ui-btn ui-btn-primary w-full" type="submit" disabled={saving || !newUsername.trim()}>
              {saving ? "Saving…" : "Add / Update"}
            </button>
          </div>
        </form>

        <div className="mt-3 text-xs text-muted-foreground">
          Roles: <span className="font-medium">READ</span> (clone), <span className="font-medium">WRITE</span> (push),
          <span className="font-medium"> ADMIN</span> (manage members), <span className="font-medium">OWNER</span> (full control).
        </div>

        {error ? <div className="mt-3 text-sm text-red-600">{error}</div> : null}
      </div>

      <div className="ui-card-padded">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="font-semibold">Members</div>
            <div className="text-sm text-muted-foreground">Git access is enforced from these grants.</div>
          </div>
          <button className="ui-btn ui-btn-secondary" onClick={() => void refresh()} disabled={loading || saving}>
            Refresh
          </button>
        </div>

        <div className="mt-4">
          {loading ? (
            <div className="text-sm text-muted-foreground">Loading…</div>
          ) : grants.length === 0 ? (
            <div className="text-sm text-muted-foreground">No grants yet.</div>
          ) : (
            <div className="space-y-2">
              {grants.map((g) => {
                const isOwner = g.role === "OWNER";
                const canRemoveOwner = owners.length > 1;
                const canRemove = !isOwner || canRemoveOwner;

                const isLastOwner = isOwner && owners.length <= 1;

                const editedRole = roleEdits[g.userId];
                const currentRole = editedRole ?? g.role;
                const isDirty = Boolean(editedRole && editedRole !== g.role);

                return (
                  <div key={g.userId} className="rounded-md border border-border/60 bg-background px-3 py-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <div className="truncate text-sm font-medium">{g.userHandle ?? g.userId}</div>
                          {isDirty ? (
                            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                              Unsaved
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground font-mono break-all">{g.userId}</div>
                      </div>

                      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:gap-3">
                        <label className="text-xs text-muted-foreground">
                          Role
                          <select
                            className="ui-select"
                            value={currentRole}
                            onChange={(e) =>
                              setRoleEdits((prev) => ({ ...prev, [g.userId]: e.target.value as GrantRole }))
                            }
                            disabled={saving || isLastOwner}
                            title={isLastOwner ? "Cannot change role of the last OWNER" : ""}
                          >
                            {ROLE_OPTIONS.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                          <div className="mt-1 text-[11px] text-muted-foreground">{describeRole(currentRole)}</div>
                          {isLastOwner ? (
                            <div className="mt-1 text-[11px] text-muted-foreground">This repo must always have at least one OWNER.</div>
                          ) : null}
                        </label>

                        <div className="flex items-center gap-2">
                          <button
                            className="ui-btn ui-btn-primary"
                            onClick={() => void saveRole(g.userId, currentRole)}
                            disabled={saving || !isDirty || isLastOwner}
                            title={!isDirty ? "No changes" : "Save role"}
                          >
                            Save
                          </button>
                          <button
                            className="ui-btn ui-btn-secondary"
                            onClick={() =>
                              setRoleEdits((prev) => {
                                const next = { ...prev };
                                delete next[g.userId];
                                return next;
                              })
                            }
                            disabled={saving || !isDirty || isLastOwner}
                            title={!isDirty ? "No changes" : "Discard changes"}
                          >
                            Cancel
                          </button>
                          <button
                            className="ui-btn ui-btn-secondary"
                            onClick={() => void removeGrant(g.userId)}
                            disabled={saving || !canRemove}
                            title={!canRemove ? "Cannot remove the last OWNER" : "Remove"}
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
