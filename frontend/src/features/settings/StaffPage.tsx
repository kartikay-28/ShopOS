import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, KeyRound, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useStore } from 'zustand';
import { staffApi } from '@/api/endpoints';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Field } from '@/components/Field';
import { toast } from '@/components/Toast';
import { sessionStore } from '@/features/session/sessionStore';
import type { UserResponse } from '@/types/api';
import type { Role } from '@/types/enums';

const DEMO_REASON = 'Not available in the demo shop';

export function StaffPage() {
  const session = useStore(sessionStore, (s) => s.session);
  const queryClient = useQueryClient();

  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<UserResponse | null>(null);
  const [pinTarget, setPinTarget] = useState<UserResponse | null>(null);

  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<Exclude<Role, 'OWNER'>>('CASHIER');
  const [isActive, setIsActive] = useState(true);
  const [pin, setPin] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const staffQuery = useQuery({
    queryKey: ['staff', 'list', session?.shop.id],
    queryFn: () => staffApi.list(),
    enabled: Boolean(session),
  });

  if (!session) return null;
  const isDemo = session.shop.isDemo;

  const openAdd = () => {
    setFullName('');
    setRole('CASHIER');
    setPin('');
    setPhone('');
    setPassword('');
    setAddOpen(true);
  };

  const openEdit = (user: UserResponse) => {
    setFullName(user.fullName);
    setRole(user.role === 'MANAGER' ? 'MANAGER' : 'CASHIER');
    setIsActive(user.isActive);
    setPhone(user.phone ?? '');
    setPassword('');
    setEditing(user);
  };

  const handleCreate = async () => {
    if (!fullName.trim()) return toast.error('Enter a name.');
    if (!/^\d{4}$/.test(pin)) return toast.error('PIN must be exactly 4 digits.');
    if ((phone.trim() && !password) || (!phone.trim() && password)) {
      return toast.error('Enter both phone and password, or leave both blank.');
    }
    setBusy(true);
    try {
      await staffApi.create({
        fullName: fullName.trim(),
        role,
        pin,
        phone: phone.trim() || null,
        password: password || null,
      });
      await queryClient.invalidateQueries({ queryKey: ['staff'] });
      toast.success('Staff member added');
      setAddOpen(false);
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setBusy(false);
    }
  };

  const handleUpdate = async () => {
    if (!editing) return;
    if (!fullName.trim()) return toast.error('Enter a name.');
    const sendCreds = phone.trim() !== '' && password !== '';
    if ((phone.trim() && !password && phone.trim() !== (editing.phone ?? '')) || (!phone.trim() && password)) {
      return toast.error('Provide both phone and password to change login credentials.');
    }
    setBusy(true);
    try {
      await staffApi.update(editing.id, {
        fullName: fullName.trim(),
        role,
        isActive,
        phone: sendCreds ? phone.trim() : null,
        password: sendCreds ? password : null,
      });
      await queryClient.invalidateQueries({ queryKey: ['staff'] });
      toast.success('Staff member updated');
      setEditing(null);
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResetPin = async () => {
    if (!pinTarget) return;
    if (!/^\d{4}$/.test(pin)) return toast.error('PIN must be exactly 4 digits.');
    setBusy(true);
    try {
      await staffApi.setPin(pinTarget.id, { pin });
      await queryClient.invalidateQueries({ queryKey: ['staff'] });
      toast.success('PIN updated');
      setPinTarget(null);
      setPin('');
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link
            to="/settings"
            className="inline-flex min-h-11 items-center gap-1 rounded-control px-2 text-sm font-semibold text-primary hover:bg-primary-soft"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Settings</span>
          </Link>
          <h2 className="text-xl font-bold text-ink">Staff</h2>
        </div>
        <Button
          variant="primary"
          icon={<Plus className="size-4" aria-hidden="true" />}
          disabledReason={isDemo ? DEMO_REASON : undefined}
          onClick={openAdd}
        >
          Add staff
        </Button>
      </div>

      {staffQuery.isLoading ? (
        <div className="space-y-2">
          <div className="h-16 animate-pulse rounded-panel bg-muted" />
          <div className="h-16 animate-pulse rounded-panel bg-muted" />
        </div>
      ) : staffQuery.isError ? (
        <div className="panel space-y-3 border-danger bg-expired-soft p-4" role="alert">
          <p className="font-semibold text-expired">{messageFor(staffQuery.error)}</p>
          <Button onClick={() => void staffQuery.refetch()}>Retry</Button>
        </div>
      ) : (
        <div className="panel divide-y divide-border">
          {(staffQuery.data ?? []).map((u) => (
            <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="font-semibold text-ink">{u.fullName}</p>
                <p className="text-sm text-muted-ink">
                  {u.role} · {u.isActive ? 'Active' : 'Inactive'} · {u.hasPin ? 'PIN set' : 'No PIN'}
                  {u.phone ? ` · ${u.phone}` : ''}
                </p>
              </div>
              {u.role !== 'OWNER' && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    icon={<KeyRound className="size-4" aria-hidden="true" />}
                    disabledReason={isDemo ? DEMO_REASON : undefined}
                    onClick={() => {
                      setPin('');
                      setPinTarget(u);
                    }}
                  >
                    Reset PIN
                  </Button>
                  <Button
                    icon={<Pencil className="size-4" aria-hidden="true" />}
                    disabledReason={isDemo ? DEMO_REASON : undefined}
                    onClick={() => openEdit(u)}
                  >
                    Edit
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog
        open={addOpen}
        title="Add staff"
        onClose={() => setAddOpen(false)}
        dismissible={!busy}
        footer={
          <>
            <Button disabled={busy} onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={() => void handleCreate()}>Add staff</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Name" required>
            {(a) => <input {...a} data-autofocus="" value={fullName} onChange={(e) => setFullName(e.target.value)} className="control" />}
          </Field>
          <Field label="Role" required>
            {(a) => (
              <select {...a} value={role} onChange={(e) => setRole(e.target.value as Exclude<Role, 'OWNER'>)} className="control">
                <option value="CASHIER">Cashier</option>
                <option value="MANAGER">Manager</option>
              </select>
            )}
          </Field>
          <Field label="4-digit PIN" required>
            {(a) => (
              <input
                {...a}
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                className="control num"
              />
            )}
          </Field>
          <Field label="Mobile number (optional)" hint="Required only if they sign in without switching.">
            {(a) => (
              <input
                {...a}
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                className="control num"
              />
            )}
          </Field>
          <Field label="Password (optional)">
            {(a) => <input {...a} type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="control" />}
          </Field>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(editing)}
        title="Edit staff"
        onClose={() => setEditing(null)}
        dismissible={!busy}
        footer={
          <>
            <Button disabled={busy} onClick={() => setEditing(null)}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={() => void handleUpdate()}>Save</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Name" required>
            {(a) => <input {...a} data-autofocus="" value={fullName} onChange={(e) => setFullName(e.target.value)} className="control" />}
          </Field>
          <Field label="Role" required>
            {(a) => (
              <select {...a} value={role} onChange={(e) => setRole(e.target.value as Exclude<Role, 'OWNER'>)} className="control">
                <option value="CASHIER">Cashier</option>
                <option value="MANAGER">Manager</option>
              </select>
            )}
          </Field>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            <span>Active account</span>
          </label>
          <Field label="New mobile number (optional)" hint="Leave both blank to keep current login credentials.">
            {(a) => (
              <input
                {...a}
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                className="control num"
              />
            )}
          </Field>
          <Field label="New password (optional)">
            {(a) => <input {...a} type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="control" />}
          </Field>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(pinTarget)}
        title={`Reset PIN: ${pinTarget?.fullName ?? ''}`}
        onClose={() => setPinTarget(null)}
        size="sm"
        dismissible={!busy}
        footer={
          <>
            <Button disabled={busy} onClick={() => setPinTarget(null)}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={() => void handleResetPin()}>Save PIN</Button>
          </>
        }
      >
        <Field label="New 4-digit PIN" required>
          {(a) => (
            <input
              {...a}
              data-autofocus=""
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              className="control num"
            />
          )}
        </Field>
      </Dialog>
    </div>
  );
}
