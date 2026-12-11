import { CircleAlert, Link2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { GatilhoVinculoTecnico } from '@/lib/gatilhosQueries';
import { cn } from '@/lib/utils';
import type { DadoTecnico } from '@/types/database';

export type GatilhoIdsState = 'loading' | 'ready' | 'unavailable';

export function TechnicianGatilhoIds({ tecnico, vinculos, state }: {
  tecnico: DadoTecnico;
  vinculos: GatilhoVinculoTecnico[] | undefined;
  state: GatilhoIdsState;
}) {
  if (state !== 'ready' || !vinculos?.length) {
    const label = state === 'loading' ? 'Carregando'
      : state === 'unavailable' ? 'Indispon\u00edvel'
      : 'Sem v\u00ednculo';
    return <span className="text-xs text-muted-foreground">{label}</span>;
  }

  const nomeCadastro = tecnico.nome.trim().replace(/\s+/g, ' ').toUpperCase();
  return (
    <div className="flex max-w-full flex-wrap gap-1">
      {vinculos.map((vinculo) => {
        const localizado = tecnico.ativo && Boolean(vinculo.cadastro_nome) && vinculo.cadastro_nome === nomeCadastro;
        const situacao = !tecnico.ativo ? 'T\u00e9cnico inativo'
          : !vinculo.cadastro_nome ? 'Cadastro pendente'
          : localizado ? 'Associado ao cadastro' : 'Cadastro alterado';
        const Icon = localizado ? Link2 : CircleAlert;
        return (
          <Popover key={vinculo.id_externo}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={cn(
                  'h-auto min-h-9 min-w-0 max-w-full gap-1 whitespace-normal px-2 py-1 font-mono text-xs',
                  !localizado && 'border-amber-400/70 text-amber-700 dark:text-amber-400',
                )}
                aria-label={'Conferir v\u00ednculo do ID ' + vinculo.id_externo}
              >
                <Icon className="size-3.5 shrink-0" aria-hidden />
                <span className="break-all">{vinculo.id_externo}</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="start"
              className="max-w-[calc(100vw-24px)] space-y-3 p-3"
              aria-label={'V\u00ednculo do ID ' + vinculo.id_externo}
            >
              <p className="break-words text-sm font-semibold">ID Imperium {vinculo.id_externo}</p>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 text-xs">
                <dt className="text-muted-foreground">Login</dt>
                <dd className="break-words font-mono">{vinculo.login_tecnico}</dd>
                <dt className="text-muted-foreground">Cidade</dt>
                <dd className="break-words">{vinculo.cidade}</dd>
                <dt className="text-muted-foreground">Titular no Sistema Claro</dt>
                <dd className="break-words">{vinculo.titular}</dd>
                <dt className="text-muted-foreground">Cadastro</dt>
                <dd className="break-words font-medium">{situacao}</dd>
              </dl>
            </PopoverContent>
          </Popover>
        );
      })}
    </div>
  );
}
