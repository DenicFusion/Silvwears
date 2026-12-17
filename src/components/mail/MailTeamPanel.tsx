import { Loader2, Shield, Trash2, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  inviteTeamMemberApi,
  revokeTeamMemberApi,
  toggleTeamMemberApi,
} from '../../lib/mailApi';
import type { MailTeamMember } from '../../shared/mailTypes';

interface MailTeamPanelProps {
  teamMembers: MailTeamMember[];
  onChange: (next: MailTeamMember[]) => void;
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}

export function MailTeamPanel({
  teamMembers,
  onChange,
  onToast,
}: MailTeamPanelProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    setSaving(true);
    try {
      const res = await inviteTeamMemberApi({
        name: name.trim(),
        email: email.trim().toLowerCase(),
      });
      const existingIdx = teamMembers.findIndex((m) => m.id === res.member.id);
      const next =
        existingIdx >= 0
          ? teamMembers.map((m) => (m.id === res.member.id ? res.member : m))
          : [...teamMembers, res.member].sort((a, b) =>
              a.email.localeCompare(b.email)
            );
      onChange(next);
      setName('');
      setEmail('');
      onToast(`Access granted to ${res.member.email}.`, 'ok');
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not invite team member.',
        'err'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (member: MailTeamMember) => {
    setBusyId(member.id);
    try {
      const res = await toggleTeamMemberApi(member.id, !member.active);
      onChange(teamMembers.map((m) => (m.id === member.id ? res.member : m)));
      onToast(
        `${res.member.email} is now ${res.member.active ? 'active' : 'paused'}.`,
        'ok'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async (member: MailTeamMember) => {
    if (confirmRevokeId !== member.id) {
      setConfirmRevokeId(member.id);
      return;
    }
    setBusyId(member.id);
    try {
      await revokeTeamMemberApi(member.id);
      onChange(teamMembers.filter((m) => m.id !== member.id));
      setConfirmRevokeId(null);
      onToast(`Revoked access for ${member.email}.`, 'ok');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Revoke failed.', 'err');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-w-0 space-y-5">
      <section className="rounded-2xl border border-[#252A38] bg-[#12151E] p-4 text-[#F4F2ED] sm:p-5">
        <div className="mb-4 flex items-start gap-2.5">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#D8B467]/15 text-[#D8B467]">
            <Shield size={18} />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold text-[#F4F2ED]">
              Webmail Team Access
            </h2>
            <p className="text-xs text-[#9AA0B2]">
              Team members sign in with Google or Firebase using their invited email. They see open unassigned threads and threads assigned to them.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleInvite}
          className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end"
        >
          <label className="block text-xs font-semibold text-[#9AA0B2]">
            Name
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Amaka"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#282D3B] bg-[#0D1017] px-3 py-2 text-sm text-[#F4F2ED]"
            />
          </label>

          <label className="block text-xs font-semibold text-[#9AA0B2]">
            Email address
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="support-agent@gmail.com"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#282D3B] bg-[#0D1017] px-3 py-2 text-sm text-[#F4F2ED]"
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#D8B467] px-4 py-2.5 text-xs font-extrabold text-[#0F1117] disabled:opacity-60"
          >
            {saving ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <UserPlus size={14} />
            )}
            <span>Invite</span>
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-[#252A38] bg-[#12151E] p-4 text-[#F4F2ED] sm:p-5">
        <h3 className="m-0 mb-3 font-display text-base font-bold text-[#F4F2ED]">
          Invited Members ({teamMembers.length})
        </h3>

        {teamMembers.length === 0 ? (
          <p className="text-xs text-[#8E95A8]">
            No team members invited yet. Only owners have access right now.
          </p>
        ) : (
          <div className="space-y-2.5">
            {teamMembers.map((member) => (
              <div
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#242937] bg-[#0D1017] p-3.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#F4F2ED]">
                    {member.name}
                  </p>
                  <p className="truncate text-xs text-[#8E95A8]">
                    {member.email}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === member.id}
                    onClick={() => handleToggle(member)}
                    className={`min-h-[36px] cursor-pointer rounded-lg border px-3 py-1 text-xs font-bold ${
                      member.active
                        ? 'border-[#2E9E6B]/50 bg-[#2E9E6B]/15 text-[#5BD39C]'
                        : 'border-[#3A4154] bg-[#181C27] text-[#9AA0B2]'
                    }`}
                  >
                    {member.active ? 'Active' : 'Paused'}
                  </button>

                  <button
                    type="button"
                    disabled={busyId === member.id}
                    onClick={() => handleRevoke(member)}
                    onBlur={() => setConfirmRevokeId(null)}
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-[#D6453D]/40 bg-[#D6453D]/10 px-3 py-1 text-xs font-bold text-[#F2766B]"
                  >
                    <Trash2 size={13} />
                    <span>
                      {confirmRevokeId === member.id ? 'Confirm' : 'Revoke'}
                    </span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
