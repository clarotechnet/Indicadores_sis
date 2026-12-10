import { useState, type FormEvent } from 'react';
import { Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';

export function TechnicianRequestDialog({ rejected }: { rejected: boolean }) {
  const { resubmitTechnicianRequest } = useAuth();
  const [open, setOpen] = useState(false);
  const [login, setLogin] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const onOpenChange = (next: boolean) => {
    if (saving) return;
    setOpen(next);
    setLogin('');
    setError('');
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || !login.trim()) return;
    setError('');
    setSaving(true);
    try {
      const result = await resubmitTechnicianRequest(login);
      if (result.error) {
        setError(result.error);
        return;
      }
      setOpen(false);
      toast.success('Solicita\u00e7\u00e3o enviada para aprova\u00e7\u00e3o.');
    } catch {
      setError('N\u00e3o foi poss\u00edvel reenviar a solicita\u00e7\u00e3o.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button type="button">
          <Send className="size-4" />
          {rejected ? 'Reenviar como t\u00e9cnico' : 'Solicitar como t\u00e9cnico'}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{'Solicita\u00e7\u00e3o de t\u00e9cnico'}</DialogTitle>
          <DialogDescription>{'A solicita\u00e7\u00e3o ficar\u00e1 pendente de aprova\u00e7\u00e3o.'}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="reenviar-login-tecnico">
              {'Login do t\u00e9cnico'} <span className="text-destructive" aria-hidden="true">*</span>
            </Label>
            <Input
              id="reenviar-login-tecnico"
              value={login}
              onChange={(event) => setLogin(event.target.value.toUpperCase())}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={100}
              required
              disabled={saving}
            />
          </div>
          {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={saving || !login.trim()}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              {'Enviar solicita\u00e7\u00e3o'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
