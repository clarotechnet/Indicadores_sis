import { useState, type ChangeEvent } from 'react';
import { FileUp, Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { readGatilhoWorkbook } from '@/lib/gatilhosMapping';
import { saveGatilhoMappings } from '@/lib/gatilhosQueries';

const pendencias = {
  login_candidato: 'Login candidato',
  sem_cidade: 'Sem cidade',
  sem_login: 'Sem login',
};

export function GatilhoMappingDialog({ onSaved }: { onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof readGatilhoWorkbook>> | null>(null);
  const pending = preview?.rows.filter((row) => row.pendencia).length ?? 0;

  const close = (value: boolean) => {
    if (busy) return;
    setOpen(value);
    if (!value) {
      setPreview(null);
      setError('');
    }
  };

  async function loadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    setError('');
    setPreview(null);
    if (!file) return;
    setBusy(true);
    try {
      setPreview(await readGatilhoWorkbook(file));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'N\u00e3o foi poss\u00edvel ler a planilha.');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!preview?.rows.length || preview.errors.length || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await saveGatilhoMappings(preview.rows.map((row) => row.vinculo));
      toast.success('V\u00ednculos processados', {
        description: [
          result.cadastros_localizados + ' com cadastro localizado',
          result.pendentes + ' pendentes',
          ...(result.preservados ? [result.preservados + ' existentes preservados'] : []),
        ].join(' \u00b7 '),
      });
      setOpen(false);
      setPreview(null);
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'N\u00e3o foi poss\u00edvel salvar.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogTrigger asChild>
        <Button variant="outline"><FileUp className="mr-2 size-4" />{'Importar v\u00ednculos'}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{'V\u00ednculos de Gatilhos'}</DialogTitle>
          <DialogDescription>{'Planilha de ID Imperium, titular, login, cidade e supervisor.'}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="gatilho-mapping-file">Planilha XLSX</Label>
          <Input id="gatilho-mapping-file" type="file" accept=".xlsx" disabled={busy} onChange={loadFile} />
        </div>
        {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
        {preview && (
          <>
            <p className="text-sm font-medium">
              {preview.rows.length} {'IDs identificados'} {'\u00b7'} {pending} pendentes na planilha
            </p>
            {preview.errors.length > 0 && (
              <Alert variant="destructive">
                <AlertDescription>
                  {preview.errors.length} {'problema(s) na planilha:'}
                  <ul className="mt-2 space-y-1">
                    {preview.errors.slice(0, 5).map(({ linha, motivo }) => (
                      <li key={linha}>Linha {linha}: {motivo}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
            {preview.rows.length > 0 && (
              <div className="max-h-64 min-w-0 overflow-auto rounded-md border">
                <Table className="min-w-[530px] text-xs">
                  <TableHeader>
                    <TableRow>
                      <TableHead>ID</TableHead><TableHead>Titular</TableHead>
                      <TableHead>Login</TableHead><TableHead>Cidade</TableHead>
                      <TableHead>{'Situa\u00e7\u00e3o'}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.rows.map(({ linha, vinculo, pendencia }) => (
                      <TableRow key={linha}>
                        <TableCell>{vinculo.id_externo}</TableCell>
                        <TableCell className="font-medium">{vinculo.titular}</TableCell>
                        <TableCell>{vinculo.login_tecnico ?? '\u2014'}</TableCell>
                        <TableCell>{vinculo.cidade ?? '\u2014'}</TableCell>
                        <TableCell>{pendencia ? pendencias[pendencia] : 'Para validar'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => close(false)}>Cancelar</Button>
          <Button disabled={busy || !preview?.rows.length || Boolean(preview.errors.length)} onClick={save}>
            {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Save className="mr-2 size-4" />}
            {'Salvar v\u00ednculos'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
