'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { 
  collection, 
  Timestamp,
  doc, 
  setDoc, 
  updateDoc, 
  deleteDoc, 
  onSnapshot 
} from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import {
  BusinessMember,
  BusinessInvite,
  BusinessRole,
  ModulePermissions,
  ROLE_PRESETS,
  ROLE_DESCRIPTIONS,
  TEAM_INVITE_EMAIL,
  MODULE_LABELS,
  getDefaultPermissionsForRole,
  OWNER_PERMISSIONS
} from '@/types';
import {
  Users,
  UserPlus,
  Shield,
  ShieldCheck,
  ShieldAlert,
  Mail,
  Clock,
  CheckCircle2,
  XCircle,
  MoreVertical,
  Trash2,
  UserX,
  UserCheck,
  Edit2,
  Copy,
  Check,
  AlertCircle,
  Loader2,
  ArrowLeft,
  X,
  Lock,
  ChevronRight,
  Info,
  Send,
  ExternalLink,
  Key
} from 'lucide-react';
import Link from 'next/link';

export default function TeamManagementPage() {
  const router = useRouter();
  const { user, business, isOwner, canManageTeam, activeBusinessRole } = useAuth();

  const [members, setMembers] = useState<BusinessMember[]>([]);
  const [invites, setInvites] = useState<BusinessInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Invite Modal State
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<BusinessRole>('billing_executive');
  const [customPermissions, setCustomPermissions] = useState<ModulePermissions>(
    getDefaultPermissionsForRole('billing_executive')
  );
  const [isSendingInvite, setIsSendingInvite] = useState(false);

  // Edit Role Modal State
  const [editingMember, setEditingMember] = useState<BusinessMember | null>(null);
  const [editRole, setEditRole] = useState<BusinessRole>('billing_executive');
  const [editPermissions, setEditPermissions] = useState<ModulePermissions>(
    getDefaultPermissionsForRole('billing_executive')
  );
  const [isUpdatingMember, setIsUpdatingMember] = useState(false);

  // Delete Confirmation State
  const [memberToDelete, setMemberToDelete] = useState<BusinessMember | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [resendingInviteId, setResendingInviteId] = useState<string | null>(null);
  const [smtpModalInfo, setSmtpModalInfo] = useState<{
    isOpen: boolean;
    email: string;
    gmailComposeUrl?: string;
    reason?: string;
  } | null>(null);

  // Listen to members and invites subcollections
  useEffect(() => {
    if (!business?.id) {
      setLoading(false);
      return;
    }

    setLoading(true);

    const membersRef = collection(db, `businesses/${business.id}/members`);
    const unsubMembers = onSnapshot(membersRef, (snapshot) => {
      const list: BusinessMember[] = [];
      snapshot.forEach((d) => {
        list.push({ id: d.id, ...d.data() } as unknown as BusinessMember);
      });
      // Put owner first, then sort by name
      list.sort((a, b) => {
        if (a.role === 'owner') return -1;
        if (b.role === 'owner') return 1;
        return (a.displayName || a.email).localeCompare(b.displayName || b.email);
      });
      setMembers(list);
      setLoading(false);
    }, (err) => {
      if (process.env.NODE_ENV !== 'production') console.error('Error listening to members:', err);
      setLoading(false);
    });

    const invitesRef = collection(db, `businesses/${business.id}/invites`);
    const unsubInvites = onSnapshot(invitesRef, (snapshot) => {
      const list: BusinessInvite[] = [];
      snapshot.forEach((d) => {
        list.push({ id: d.id, ...d.data() } as BusinessInvite);
      });
      setInvites(list);
    }, (err) => {
      if (process.env.NODE_ENV !== 'production') console.warn('Invites subscription notice:', err);
    });

    return () => {
      unsubMembers();
      unsubInvites();
    };
  }, [business?.id]);

  const showNotification = (text: string, type: 'success' | 'error' = 'success') => {
    setFeedbackMsg({ text, type });
    setTimeout(() => setFeedbackMsg(null), 4000);
  };

  const handleRoleChange = (role: BusinessRole, isEdit: boolean = false) => {
    if (isEdit) {
      setEditRole(role);
      if (role !== 'custom') {
        setEditPermissions(getDefaultPermissionsForRole(role));
      }
    } else {
      setInviteRole(role);
      if (role !== 'custom') {
        setCustomPermissions(getDefaultPermissionsForRole(role));
      }
    }
  };

  const requestDelivery = async (inviteId: string, mode: 'send' | 'compose') => {
    if (!business?.id || !user) throw new Error('Sign in to manage invitations.');
    const token = await user.getIdToken();
    const response = await fetch('/api/team/invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ businessId: business.id, inviteId, mode }),
    });
    const result = await response.json() as {
      success: boolean; configured?: boolean; gmailComposeUrl?: string; loginUrl?: string; error?: string;
    };
    if (!response.ok && !result.gmailComposeUrl) throw new Error(result.error || 'Invitation delivery is unavailable.');
    return result;
  };

  const showDeliveryResult = (email: string, result: Awaited<ReturnType<typeof requestDelivery>>) => {
    if (result.success) {
      showNotification('Invitation email sent to ' + email + '.', 'success');
    } else {
      setSmtpModalInfo({
        isOpen: true, email, gmailComposeUrl: result.gmailComposeUrl,
        reason: result.error || 'Open Gmail to send this invitation manually.',
      });
    }
  };

  const handleSendInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!business?.id || !user || isSendingInvite) return;
    const email = inviteEmail.toLowerCase().trim();
    if (email.length > 254 || !TEAM_INVITE_EMAIL.test(email)) {
      showNotification('Please enter a valid email address.', 'error');
      return;
    }
    if (members.some((member) => member.email.toLowerCase() === email)) {
      showNotification('This account is already on the team roster.', 'error');
      return;
    }
    if (invites.some((invite) => invite.id === email && invite.status === 'pending'
      && invite.expiresAtUtc?.toMillis() && invite.expiresAtUtc.toMillis() > Date.now())) {
      showNotification('A pending invitation already exists. Use the existing invitation to resend it.', 'error');
      return;
    }

    setIsSendingInvite(true);
    let saved = false;
    try {
      const permissions = inviteRole === 'custom' ? customPermissions : getDefaultPermissionsForRole(inviteRole);
      const expiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await setDoc(doc(db, 'businesses', business.id, 'invites', email), {
        email, role: inviteRole, permissions, invitedBy: user.uid, businessId: business.id,
        businessName: business.name, createdAt: new Date().toISOString(),
        expiresAt: expiry.toISOString(), expiresAtUtc: Timestamp.fromDate(expiry), status: 'pending',
      });
      saved = true;
      setIsInviteModalOpen(false);
      setInviteEmail('');
      setInviteRole('billing_executive');
      setCustomPermissions(getDefaultPermissionsForRole('billing_executive'));
      showDeliveryResult(email, await requestDelivery(email, 'send'));
    } catch (error: unknown) {
      showNotification(saved
        ? 'Invitation saved. ' + (error instanceof Error ? error.message : 'Email delivery is unavailable.')
        : 'Could not save the invitation. Refresh the roster and try again.', 'error');
    } finally {
      setIsSendingInvite(false);
    }
  };

  const handleResendInviteEmail = async (invite: BusinessInvite) => {
    if (!invite.id) return;
    setResendingInviteId(invite.id);
    try {
      showDeliveryResult(invite.email, await requestDelivery(invite.id, 'send'));
    } catch (error: unknown) {
      showNotification(error instanceof Error ? error.message : 'Email delivery is unavailable.', 'error');
    } finally {
      setResendingInviteId(null);
    }
  };

  const handleOpenInGmail = async (invite: BusinessInvite) => {
    if (!invite.id) return;
    try {
      showDeliveryResult(invite.email, await requestDelivery(invite.id, 'compose'));
    } catch (error: unknown) {
      showNotification(error instanceof Error ? error.message : 'Could not prepare an invitation.', 'error');
    }
  };

  const handleOpenEditModal = (member: BusinessMember) => {
    if (member.role === 'owner') return; // Owner cannot be edited
    setEditingMember(member);
    setEditRole(member.role);
    setEditPermissions(member.permissions || getDefaultPermissionsForRole(member.role));
  };

  const handleSaveMemberRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business?.id || !editingMember) return;

    setIsUpdatingMember(true);
    try {
      const memberRef = doc(db, `businesses/${business.id}/members`, editingMember.uid);
      const permissions = editRole === 'custom' ? editPermissions : getDefaultPermissionsForRole(editRole);

      await updateDoc(memberRef, {
        role: editRole,
        permissions,
        updatedAt: new Date().toISOString()
      });

      setEditingMember(null);
      showNotification(`Updated role for ${editingMember.displayName || editingMember.email} to ${editRole}.`);
    } catch (err: unknown) {
      if (process.env.NODE_ENV !== 'production') console.error('Error updating member:', err);
      showNotification((err as Error).message || 'Failed to update member role.', 'error');
    } finally {
      setIsUpdatingMember(false);
    }
  };

  const handleToggleRevokeStatus = async (member: BusinessMember) => {
    if (!business?.id || member.role === 'owner') return;

    const newStatus = member.status === 'revoked' ? 'active' : 'revoked';
    try {
      const memberRef = doc(db, `businesses/${business.id}/members`, member.uid);
      await updateDoc(memberRef, {
        status: newStatus,
        updatedAt: new Date().toISOString()
      });

      showNotification(
        newStatus === 'revoked'
          ? `Access revoked for ${member.displayName || member.email}.`
          : `Access restored for ${member.displayName || member.email}.`
      );
    } catch (err: unknown) {
      if (process.env.NODE_ENV !== 'production') console.error('Error updating status:', err);
      showNotification((err as Error).message || 'Failed to update access status.', 'error');
    }
  };

  const handleDeleteMember = async () => {
    if (!business?.id || !memberToDelete || memberToDelete.role === 'owner') return;

    setIsDeleting(true);
    try {
      const memberRef = doc(db, `businesses/${business.id}/members`, memberToDelete.uid);
      await deleteDoc(memberRef);
      setMemberToDelete(null);
      showNotification(`Removed ${memberToDelete.displayName || memberToDelete.email} from the team.`);
    } catch (err: unknown) {
      if (process.env.NODE_ENV !== 'production') console.error('Error deleting member:', err);
      showNotification((err as Error).message || 'Failed to remove member.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRevokeInvite = async (inviteId?: string) => {
    if (!business?.id || !inviteId) return;

    try {
      const inviteRef = doc(db, `businesses/${business.id}/invites`, inviteId);
      await deleteDoc(inviteRef);
      showNotification('Invitation cancelled.');
    } catch (err: unknown) {
      if (process.env.NODE_ENV !== 'production') console.error('Error revoking invite:', err);
      showNotification('Failed to cancel invite.', 'error');
    }
  };

  const handleCopyInviteInstructions = async (invite: BusinessInvite) => {
    if (!invite.id) return;
    try {
      const { loginUrl } = await requestDelivery(invite.id, 'compose');
      if (!loginUrl) throw new Error('Invitation link is unavailable.');
      await navigator.clipboard.writeText('Verify your invited email and sign in to UdyamMitra at ' + loginUrl);
      setCopiedInviteId(invite.id);
      setTimeout(() => setCopiedInviteId(null), 2500);
    } catch (error: unknown) {
      showNotification(error instanceof Error ? error.message : 'Could not copy the invitation.', 'error');
    }
  };

  if (!canManageTeam && !isOwner) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-6 text-center max-w-lg mx-auto">
        <div className="w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 flex items-center justify-center mb-6">
          <Lock className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-heading font-bold text-white mb-2">Owner Privilege Required</h2>
        <p className="text-sm text-zinc-400 mb-6">
          Only the business owner can manage team members, invite employees, and configure role-based permissions.
        </p>
        <Link
          href="/dashboard"
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 text-zinc-950 font-bold text-xs"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to Dashboard</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-5xl space-y-6 pb-20 pt-2">
      {/* Breadcrumb & Navigation */}
      <div className="flex items-center gap-2 text-xs text-zinc-500 font-medium">
        <Link href="/settings" className="hover:text-white transition-colors">Settings</Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-emerald-400 font-semibold">Team & Permissions</span>
      </div>

      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-heading font-bold tracking-tight text-white">Team Access & Roles</h1>
            <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-bold">
              Multi-User Vault
            </span>
          </div>
          <p className="text-xs text-[#9A9C97] mt-1 font-medium max-w-2xl leading-relaxed">
            Grant employees restricted access to your business account with dedicated roles and least-privilege security enforced directly in Firestore.
          </p>
        </div>

        <button
          onClick={() => setIsInviteModalOpen(true)}
          className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-heading font-bold text-xs px-4 py-2.5 rounded-xl transition-all active:scale-[0.98] shadow-md shadow-emerald-500/20"
        >
          <UserPlus className="w-4 h-4 stroke-[2.5]" />
          <span>Add Employee</span>
        </button>
      </div>

      {/* Feedback Toast */}
      {feedbackMsg && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-xs font-bold transition-all ${
            feedbackMsg.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
              : 'bg-red-500/15 border-red-500/30 text-red-400'
          }`}
        >
          {feedbackMsg.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedbackMsg.text}</span>
        </div>
      )}

      {/* Informational Callout */}
      <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] flex items-start gap-3.5">
        <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <div className="text-xs text-zinc-400 space-y-1">
          <p className="font-semibold text-zinc-200">How Team Access Works</p>
          <p className="leading-relaxed">
            Invite an employee using their Google or work email. They can accept by verifying that email address and signing in with it.
          </p>
        </div>
      </div>

      {/* Active Team Roster Section */}
      <div className="bg-[#141714] rounded-2xl border border-white/[0.08] shadow-md overflow-hidden">
        <div className="p-5 border-b border-white/[0.06] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Users className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-heading font-bold text-white">
              Team Members ({members.length})
            </h2>
          </div>
          <span className="text-[10px] font-mono text-zinc-500">Live Roster</span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center p-12 text-zinc-500">
            <Loader2 className="w-6 h-6 animate-spin text-emerald-500" />
          </div>
        ) : members.length === 0 ? (
          <div className="p-8 text-center text-zinc-500 text-xs">
            No team members added yet. Click &quot;Add Employee&quot; to invite staff.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.04]">
            {members.map((member) => {
              const isMemberOwner = member.role === 'owner';
              const roleMeta = ROLE_DESCRIPTIONS[member.role] || ROLE_DESCRIPTIONS.custom;
              const isRevoked = member.status === 'revoked';

              return (
                <div
                  key={member.uid}
                  className={`p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-colors ${
                    isRevoked ? 'bg-red-500/[0.02] opacity-75' : 'hover:bg-white/[0.02]'
                  }`}
                >
                  {/* Left: Avatar & Info */}
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold shrink-0 border ${
                        isMemberOwner
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                          : isRevoked
                          ? 'bg-red-500/20 text-red-300 border-red-500/30'
                          : 'bg-zinc-800 text-zinc-300 border-zinc-700'
                      }`}
                    >
                      {(member.displayName || member.email || 'U').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-white truncate">
                          {member.displayName || member.email.split('@')[0]}
                        </span>
                        {isMemberOwner && (
                          <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-emerald-500 text-zinc-950 font-bold">
                            Vault Owner
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${roleMeta.badgeColor}`}
                        >
                          {roleMeta.title}
                        </span>
                        {isRevoked ? (
                          <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/30 text-red-400 font-bold">
                            Access Revoked
                          </span>
                        ) : (
                          <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-medium">
                            Active
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">{member.email}</p>
                    </div>
                  </div>

                  {/* Right: Actions */}
                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    {isMemberOwner ? (
                      <span className="text-[10px] font-mono text-zinc-500 italic py-1 px-2.5">
                        Protected Root Account
                      </span>
                    ) : (
                      <>
                        <button
                          onClick={() => handleOpenEditModal(member)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.08] text-white text-xs font-medium transition-colors"
                          title="Change Role & Permissions"
                        >
                          <Edit2 className="w-3.5 h-3.5 text-zinc-400" />
                          <span>Edit Role</span>
                        </button>

                        <button
                          onClick={() => handleToggleRevokeStatus(member)}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                            isRevoked
                              ? 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20'
                              : 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/20'
                          }`}
                          title={isRevoked ? 'Restore Access' : 'Temporarily Revoke Access'}
                        >
                          {isRevoked ? (
                            <>
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Restore</span>
                            </>
                          ) : (
                            <>
                              <UserX className="w-3.5 h-3.5" />
                              <span>Revoke</span>
                            </>
                          )}
                        </button>

                        <button
                          onClick={() => setMemberToDelete(member)}
                          className="p-1.5 rounded-lg hover:bg-red-500/10 text-zinc-400 hover:text-red-400 transition-colors"
                          title="Remove from Team"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Pending Invitations Section */}
      <div className="bg-[#141714] rounded-2xl border border-white/[0.08] shadow-md overflow-hidden">
        <div className="p-5 border-b border-white/[0.06] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Mail className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-heading font-bold text-white">
              Pending Invitations ({invites.filter((i) => i.status === 'pending').length})
            </h2>
          </div>
          <span className="text-[10px] font-mono text-zinc-500">Awaiting User Login</span>
        </div>

        {invites.filter((i) => i.status === 'pending').length === 0 ? (
          <div className="p-8 text-center text-zinc-500 text-xs">
            No pending invitations. When you invite employees by email, they will appear here until they sign in.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.04]">
            {invites
              .filter((i) => i.status === 'pending')
              .map((invite) => {
                const roleMeta = ROLE_DESCRIPTIONS[invite.role] || ROLE_DESCRIPTIONS.custom;
                const isCopied = copiedInviteId === invite.id;

                return (
                  <div
                    key={invite.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-400 shrink-0">
                        <Mail className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-white truncate">{invite.email}</span>
                          <span
                            className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${roleMeta.badgeColor}`}
                          >
                            {roleMeta.title}
                          </span>
                          <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 font-medium flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>Pending Sign-In</span>
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-500 mt-0.5">
                          Invited on {invite.createdAt ? new Date(invite.createdAt).toLocaleDateString() : 'recently'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0 flex-wrap">
                      <button
                        onClick={() => handleResendInviteEmail(invite)}
                        disabled={resendingInviteId === (invite.id || invite.email)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-400 text-xs font-semibold transition-all disabled:opacity-50 active:scale-95"
                        title="Send or resend invitation email via SMTP"
                      >
                        {resendingInviteId === (invite.id || invite.email) ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Sending...</span>
                          </>
                        ) : (
                          <>
                            <Send className="w-3.5 h-3.5" />
                            <span>Send Email</span>
                          </>
                        )}
                      </button>

                      <button
                        onClick={() => handleOpenInGmail(invite)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-300 hover:text-white text-xs font-medium transition-colors"
                        title="Open ready-to-send invitation in Gmail Web"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
                        <span className="hidden md:inline">Open Gmail</span>
                      </button>

                      <button
                        onClick={() => handleCopyInviteInstructions(invite)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.08] border border-white/[0.08] text-white text-xs font-medium transition-colors"
                        title="Copy login instructions for employee"
                      >
                        {isCopied ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span className="text-emerald-400">Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-zinc-400" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>

                      <button
                        onClick={() => handleRevokeInvite(invite.id)}
                        className="p-1.5 rounded-lg hover:bg-red-500/10 text-zinc-400 hover:text-red-400 transition-colors"
                        title="Cancel Invitation"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </div>

      {/* ============================================================ */}
      {/* MODAL 1: ADD EMPLOYEE / CREATE INVITATION */}
      {/* ============================================================ */}
      {isInviteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-2xl rounded-2xl bg-[#141714] border border-white/10 shadow-2xl overflow-hidden p-6 space-y-5 max-h-[90vh] overflow-y-auto layout-scrollbar">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-emerald-400" />
                <h3 className="font-heading font-bold text-base text-white">Add Employee to Business Vault</h3>
              </div>
              <button
                onClick={() => setIsInviteModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSendInvite} className="space-y-5 text-xs">
              <div>
                <label className="text-[11px] font-mono text-[#9A9C97] block mb-1.5 uppercase">
                  Employee Google or Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="employee@company.com"
                  className="w-full bg-[#0D0F0D] border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-emerald-500 transition-all font-medium placeholder:text-zinc-600"
                />
                <p className="text-[10px] text-zinc-500 mt-1">
                  The employee must sign in using this exact email address.
                </p>
              </div>

              <div>
                <label className="text-[11px] font-mono text-[#9A9C97] block mb-1.5 uppercase">
                  Select Role & Responsibility *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(['manager', 'accountant', 'billing_executive', 'storekeeper', 'custom'] as BusinessRole[]).map(
                    (role) => {
                      const isSelected = inviteRole === role;
                      const meta = ROLE_DESCRIPTIONS[role];

                      return (
                        <div
                          key={role}
                          onClick={() => handleRoleChange(role, false)}
                          className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                            isSelected
                              ? 'bg-emerald-500/10 border-emerald-500/50 shadow-sm'
                              : 'bg-white/[0.02] border-white/[0.06] hover:border-white/20 hover:bg-white/[0.04]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs text-white">{meta.title}</span>
                            {isSelected && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                          </div>
                          <p className="text-[10px] text-zinc-400 mt-1 line-clamp-2 leading-tight">
                            {meta.description}
                          </p>
                        </div>
                      );
                    }
                  )}
                </div>
              </div>

              {/* Live Permission Preview Matrix */}
              <div className="rounded-xl bg-[#0D0F0D] border border-white/[0.06] p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                  <span className="text-[11px] font-mono font-bold text-zinc-300 uppercase">
                    Permissions for &ldquo;{ROLE_DESCRIPTIONS[inviteRole]?.title}&rdquo;
                  </span>
                  {inviteRole === 'custom' && (
                    <span className="text-[10px] text-emerald-400 font-mono">Custom Editable</span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(Object.keys(MODULE_LABELS) as (keyof ModulePermissions)[]).map((module) => {
                    const currentPerm =
                      inviteRole === 'custom'
                        ? customPermissions[module]
                        : ROLE_PRESETS[inviteRole as Exclude<BusinessRole, 'custom'>]?.[module] || 'none';
                    const labelInfo = MODULE_LABELS[module];

                    return (
                      <div
                        key={module}
                        className="flex items-center justify-between p-2 rounded-lg bg-white/[0.02] border border-white/[0.04]"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="text-xs font-medium text-white truncate">{labelInfo.label}</p>
                        </div>

                        {inviteRole === 'custom' ? (
                          <select
                            value={currentPerm}
                            disabled={module === 'settings'} // Settings edit is restricted to owner
                            onChange={(e) => {
                              const val = e.target.value as ModulePermissions[typeof module];
                              setCustomPermissions((prev) => ({ ...prev, [module]: val }));
                            }}
                            className="bg-[#141714] border border-white/10 rounded-lg px-2 py-1 text-[11px] text-white focus:outline-none focus:border-emerald-500"
                          >
                            <option value="none">None</option>
                            <option value="view">View</option>
                            {module !== 'reports' && module !== 'settings' && (
                              <option value="edit">Edit</option>
                            )}
                          </select>
                        ) : (
                          <span
                            className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                              currentPerm === 'edit'
                                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                : currentPerm === 'view'
                                ? 'bg-blue-500/15 text-blue-400 border border-blue-500/30'
                                : 'bg-zinc-800 text-zinc-500'
                            }`}
                          >
                            {currentPerm.toUpperCase()}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex gap-3 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setIsInviteModalOpen(false)}
                  className="w-1/3 py-2.5 rounded-xl border border-white/10 text-white font-medium hover:bg-white/5 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSendingInvite || !inviteEmail.trim()}
                  className="w-2/3 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-heading font-bold transition-all shadow-md disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isSendingInvite ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <UserPlus className="w-4 h-4 stroke-[2.5]" />
                  )}
                  <span>{isSendingInvite ? 'Creating Invite...' : 'Send Invitation'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL 2: EDIT MEMBER ROLE & PERMISSIONS */}
      {/* ============================================================ */}
      {editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-2xl rounded-2xl bg-[#141714] border border-white/10 shadow-2xl overflow-hidden p-6 space-y-5 max-h-[90vh] overflow-y-auto layout-scrollbar">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-emerald-400" />
                <h3 className="font-heading font-bold text-base text-white">
                  Edit Role for {editingMember.displayName || editingMember.email}
                </h3>
              </div>
              <button
                onClick={() => setEditingMember(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMemberRole} className="space-y-5 text-xs">
              <div>
                <label className="text-[11px] font-mono text-[#9A9C97] block mb-1.5 uppercase">
                  Select Role
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(['manager', 'accountant', 'billing_executive', 'storekeeper', 'custom'] as BusinessRole[]).map(
                    (role) => {
                      const isSelected = editRole === role;
                      const meta = ROLE_DESCRIPTIONS[role];

                      return (
                        <div
                          key={role}
                          onClick={() => handleRoleChange(role, true)}
                          className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                            isSelected
                              ? 'bg-emerald-500/10 border-emerald-500/50 shadow-sm'
                              : 'bg-white/[0.02] border-white/[0.06] hover:border-white/20 hover:bg-white/[0.04]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs text-white">{meta.title}</span>
                            {isSelected && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                          </div>
                          <p className="text-[10px] text-zinc-400 mt-1 line-clamp-2 leading-tight">
                            {meta.description}
                          </p>
                        </div>
                      );
                    }
                  )}
                </div>
              </div>

              {/* Permission Preview */}
              <div className="rounded-xl bg-[#0D0F0D] border border-white/[0.06] p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                  <span className="text-[11px] font-mono font-bold text-zinc-300 uppercase">
                    Active Module Permissions
                  </span>
                  {editRole === 'custom' && (
                    <span className="text-[10px] text-emerald-400 font-mono">Custom Editable</span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(Object.keys(MODULE_LABELS) as (keyof ModulePermissions)[]).map((module) => {
                    const currentPerm =
                      editRole === 'custom'
                        ? editPermissions[module]
                        : ROLE_PRESETS[editRole as Exclude<BusinessRole, 'custom'>]?.[module] || 'none';
                    const labelInfo = MODULE_LABELS[module];

                    return (
                      <div
                        key={module}
                        className="flex items-center justify-between p-2 rounded-lg bg-white/[0.02] border border-white/[0.04]"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="text-xs font-medium text-white truncate">{labelInfo.label}</p>
                        </div>

                        {editRole === 'custom' ? (
                          <select
                            value={currentPerm}
                            disabled={module === 'settings'}
                            onChange={(e) => {
                              const val = e.target.value as ModulePermissions[typeof module];
                              setEditPermissions((prev) => ({ ...prev, [module]: val }));
                            }}
                            className="bg-[#141714] border border-white/10 rounded-lg px-2 py-1 text-[11px] text-white focus:outline-none focus:border-emerald-500"
                          >
                            <option value="none">None</option>
                            <option value="view">View</option>
                            {module !== 'reports' && module !== 'settings' && (
                              <option value="edit">Edit</option>
                            )}
                          </select>
                        ) : (
                          <span
                            className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                              currentPerm === 'edit'
                                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                : currentPerm === 'view'
                                ? 'bg-blue-500/15 text-blue-400 border border-blue-500/30'
                                : 'bg-zinc-800 text-zinc-500'
                            }`}
                          >
                            {currentPerm.toUpperCase()}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex gap-3 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="w-1/3 py-2.5 rounded-xl border border-white/10 text-white font-medium hover:bg-white/5 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingMember}
                  className="w-2/3 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-heading font-bold transition-all shadow-md disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isUpdatingMember ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4 stroke-[2.5]" />
                  )}
                  <span>{isUpdatingMember ? 'Saving Role...' : 'Save Role Changes'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL 3: DELETE CONFIRMATION */}
      {/* ============================================================ */}
      {memberToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-md rounded-2xl bg-[#141714] border border-white/10 shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-400">
              <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-heading font-bold text-sm text-white">Remove Team Member?</h3>
                <p className="text-xs text-zinc-400">This action cannot be undone.</p>
              </div>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              Are you sure you want to remove <span className="font-bold text-white">{memberToDelete.displayName || memberToDelete.email}</span> from this business vault? They will immediately lose access to all records and documents.
            </p>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setMemberToDelete(null)}
                className="w-1/2 py-2.5 rounded-xl border border-white/10 text-white text-xs font-medium hover:bg-white/5 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteMember}
                disabled={isDeleting}
                className="w-1/2 py-2.5 rounded-xl bg-red-500 hover:bg-red-400 text-white text-xs font-heading font-bold transition-all shadow-md flex items-center justify-center gap-2"
              >
                {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                <span>{isDeleting ? 'Removing...' : 'Remove Member'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ============================================================ */}
      {/* MODAL 4: SMTP CONFIGURATION & GMAIL HELPER */}
      {/* ============================================================ */}
      {smtpModalInfo?.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-lg rounded-2xl bg-[#141714] border border-white/10 shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Mail className="w-5 h-5 text-emerald-400" />
                <h3 className="font-heading font-bold text-base text-white">Send Invitation Email</h3>
              </div>
              <button
                onClick={() => setSmtpModalInfo(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{smtpModalInfo.reason || 'Email Delivery Notice'}</span>
                </p>
                <p className="text-[11px] text-amber-200/80 leading-relaxed">
                  The invitation for <strong className="text-white">{smtpModalInfo.email}</strong> is recorded and active in your database. You can dispatch the email using one of the options below:
                </p>
              </div>

              {smtpModalInfo.gmailComposeUrl && (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 space-y-2.5">
                  <div>
                    <span className="text-[10px] font-mono uppercase font-bold text-emerald-400 px-2 py-0.5 rounded bg-emerald-500/20 mr-2">Instant</span>
                    <strong className="text-white text-xs">Option 1: Send via Gmail Web (No Setup Needed)</strong>
                  </div>
                  <p className="text-zinc-300 text-[11px] leading-relaxed">
                    Open the invitation draft in Gmail, then review and send it.
                  </p>
                  <a
                    href={smtpModalInfo.gmailComposeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-heading font-bold text-xs transition-all shadow-md shadow-emerald-500/20"
                  >
                    <ExternalLink className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>Open in Gmail Draft</span>
                  </a>
                </div>
              )}

              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                <div>
                  <span className="text-[10px] font-mono uppercase font-bold text-zinc-400 px-2 py-0.5 rounded bg-white/10 mr-2">Automatic</span>
                  <strong className="text-white text-xs">Option 2: Configure Automated SMTP in .env</strong>
                </div>
                <p className="text-zinc-400 text-[11px] leading-relaxed">
                  To send invitation emails directly in the background with zero extra clicks:
                </p>
                <ol className="list-decimal list-inside text-zinc-400 text-[11px] space-y-1">
                  <li>Visit Google Account &gt; <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer" className="text-emerald-400 underline">App Passwords</a></li>
                  <li>Create a password named <code className="text-zinc-200">UdyamMitra</code></li>
                  <li>In your project root <code className="text-emerald-400 font-mono">.env</code>, paste your 16-character password into <code className="text-zinc-200 font-mono">SMTP_PASS</code></li>
                </ol>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setSmtpModalInfo(null)}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-medium text-xs transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
