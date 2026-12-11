import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link2, Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useAuth } from '@/contexts/AuthContext';
import { fetchGatilhoLinkTechnicians, saveManualGatilhoMapping } from '@/lib/gatilhosQueries';
import { normalizeGatilhoName, type GatilhoCidade } from '../../../supabase/functions/_shared/gatilhos';

type LinkTarget = { id_externo: string; titular: string; cidade: GatilhoCidade };

export function GatilhoManualMappingDialog({ target, onSaved }: { target: LinkTarget; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const changeOpen = (value: boolean) => {
    if (!saving) setOpen(value);
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline" className="h-7 gap-1.5 px-2 text-xs"
          aria-label={'Vincular t\u00e9cnico ao ID ' + target.id_externo}>
          <Link2 aria-hidden /> Vincular
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{'Vincular t\u00e9cnico'}</DialogTitle>
          <DialogDescription>ID Imperium {target.id_externo} {'\u00b7'} {target.cidade}</DialogDescription>
        </DialogHeader>
        {open && (
          <LinkForm
            target={target}
            saving={saving}
            setSaving={setSaving}
            onCancel={() => changeOpen(false)}
            onSaved={() => { setOpen(false); onSaved(); }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function LinkForm({ target, saving, setSaving, onCancel, onSaved }: {
  target: LinkTarget;
  saving: boolean;
  setSaving: (value: boolean) => void;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const { profile } = useAuth();
  const [search, setSearch] = useState('');
  const [login, setLogin] = useState('');
  const [error, setError] = useState('');
  const technicians = useQuery({
    queryKey: ['gatilho-link-technicians', profile?.id, target.cidade],
    queryFn: ({ signal }) => fetchGatilhoLinkTechnicians(target.cidade, signal),
    retry: false,
  });
  const searchKey = normalizeGatilhoName(search);
  const options = (technicians.data ?? []).filter((tecnico) =>
    tecnico.login.includes(searchKey) || normalizeGatilhoName(tecnico.nome).includes(searchKey),
  );
  const canSave = !technicians.isError && options.some((tecnico) => tecnico.login === login);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !canSave) return;
    setSaving(true);
    setError('');
    try {
      await saveManualGatilhoMapping({ ...target, login_tecnico: login, supervisor: null });
      toast.success('V\u00ednculo salvo.');
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'N\u00e3o foi poss\u00edvel salvar o v\u00ednculo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="min-w-0 space-y-4">
      <div className="space-y-0.5 border-b pb-3">
        <p className="text-xs text-muted-foreground">Titular no Sistema Claro</p>
        <p className="break-words text-sm font-semibold">{target.titular}</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="gatilho-link-search">Buscar no cadastro</Label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input id="gatilho-link-search" value={search} placeholder="Nome ou login" className="pl-9"
            disabled={saving} onChange={(event) => { setSearch(event.currentTarget.value); setLogin(''); setError(''); }} />
        </div>
        {technicians.isPending ? (
          <p role="status" className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> {'Carregando t\u00e9cnicos'}
          </p>
        ) : technicians.isError ? (
          <div className="space-y-2">
            <Alert variant="destructive"><AlertDescription>{technicians.error.message}</AlertDescription></Alert>
            <Button type="button" variant="outline" size="sm" onClick={() => void technicians.refetch()} disabled={technicians.isFetching}>
              Tentar novamente
            </Button>
          </div>
        ) : options.length === 0 ? (
          <p className="py-3 text-sm text-muted-foreground">
            {searchKey ? 'Nenhum t\u00e9cnico encontrado.' : 'Nenhum t\u00e9cnico ativo com login v\u00e1lido nesta cidade.'}
          </p>
        ) : (
          <RadioGroup aria-label={'T\u00e9cnicos cadastrados'} value={login} disabled={saving}
            onValueChange={(value) => { setLogin(value); setError(''); }}
            className="block max-h-56 overflow-y-auto rounded-md border">
            {options.map((tecnico) => (
              <div key={tecnico.login} className="flex items-center gap-3 border-b pl-3 last:border-b-0">
                <RadioGroupItem id={'gatilho-option-' + tecnico.login} value={tecnico.login} />
                <Label htmlFor={'gatilho-option-' + tecnico.login} className="min-w-0 flex-1 cursor-pointer space-y-1 py-2 pr-3">
                  <span className="block break-words font-medium leading-tight">{tecnico.nome}</span>
                  <span className="block break-words text-xs font-normal leading-tight text-muted-foreground">
                    {tecnico.login}{tecnico.supervisor ? ' \u00b7 ' + tecnico.supervisor : ''}
                  </span>
                </Label>
              </div>
            ))}
          </RadioGroup>
        )}
      </div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>Cancelar</Button>
        <Button type="submit" disabled={saving || !canSave}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />}
          {'Salvar v\u00ednculo'}
        </Button>
      </DialogFooter>
    </form>
  );
}
