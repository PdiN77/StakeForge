import type { ApiKey, Settings, Webhook } from '@stakeforge/client';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Copy,
  Database,
  Download,
  KeyRound,
  Plus,
  Send,
  Trash2,
  Upload,
  Webhook as WebhookIcon,
} from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Card,
  Checkbox,
  Confirm,
  Drawer,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  cx,
  useToast,
} from '@/components/ui';
import { api, download, downloadBlob, errorMessage, invalidateData, queryClient } from '@/lib/api';
import { CURRENCIES, useFmt } from '@/lib/format';

const TIMEZONES = [
  'America/Sao_Paulo',
  'America/Manaus',
  'America/Fortaleza',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Europe/Lisbon',
  'Europe/London',
  'Europe/Madrid',
  'Europe/Berlin',
  'Asia/Tokyo',
  'Australia/Sydney',
  'UTC',
];

function Section({
  title,
  text,
  children,
  actions,
}: {
  title: string;
  text?: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start gap-3 mb-4">
        <div className="flex-1 min-w-0">
          <h2 className="font-semibold">{title}</h2>
          {text && <p className="text-sm text-mute mt-0.5">{text}</p>}
        </div>
        {actions}
      </div>
      {children}
    </Card>
  );
}

function Preferences({ settings }: { settings: Settings }) {
  const { t } = useTranslation();
  const toast = useToast();
  const save = useMutation({
    mutationFn: (patch: Partial<Settings>) => api.settings.update(patch),
    onSuccess: (s) => {
      queryClient.setQueryData(['settings'], s);
      void invalidateData();
      toast.success(t('Preferência salva.'));
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) =>
    save.mutate({ [k]: v } as Partial<Settings>);
  const zones = TIMEZONES.includes(settings.timeZone)
    ? TIMEZONES
    : [settings.timeZone, ...TIMEZONES];
  return (
    <Section title={t('Preferências')} text={t('Aplicadas na hora em todas as telas.')}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t('Idioma')}>
          {(p) => (
            <Select
              {...p}
              value={settings.language}
              onChange={(e) => set('language', e.target.value as Settings['language'])}
              data-testid="set-language"
            >
              <option value="pt-BR">Português (Brasil)</option>
              <option value="en">English</option>
            </Select>
          )}
        </Field>
        <Field label={t('Fuso horário')}>
          {(p) => (
            <Select
              {...p}
              value={settings.timeZone}
              onChange={(e) => set('timeZone', e.target.value)}
              data-testid="set-timezone"
            >
              {zones.map((z) => (
                <option key={z}>{z}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('Formato das odds')}>
          {(p) => (
            <Select
              {...p}
              value={settings.oddsFormat}
              onChange={(e) => set('oddsFormat', e.target.value as Settings['oddsFormat'])}
              data-testid="set-odds"
            >
              <option value="decimal">{t('Decimal')} (2.50)</option>
              <option value="fractional">{t('Fracionária')} (3/2)</option>
              <option value="american">{t('Americana')} (+150)</option>
            </Select>
          )}
        </Field>
        <Field label={t('Moeda padrão')}>
          {(p) => (
            <Select
              {...p}
              value={settings.defaultCurrency}
              onChange={(e) => set('defaultCurrency', e.target.value)}
              data-testid="set-currency"
            >
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('Tema')}>
          {(p) => (
            <Select
              {...p}
              value={settings.theme}
              onChange={(e) => set('theme', e.target.value as Settings['theme'])}
              data-testid="set-theme"
            >
              <option value="dark">{t('Escuro')}</option>
              <option value="light">{t('Claro')}</option>
            </Select>
          )}
        </Field>
        <Field label={t('Formato de data')}>
          {(p) => (
            <Select
              {...p}
              value={settings.dateFormat}
              onChange={(e) => set('dateFormat', e.target.value as Settings['dateFormat'])}
              data-testid="set-date"
            >
              <option value="dd/MM/yyyy">31/12/2026</option>
              <option value="MM/dd/yyyy">12/31/2026</option>
              <option value="yyyy-MM-dd">2026-12-31</option>
            </Select>
          )}
        </Field>
      </div>
      <div className="mt-4">
        <Checkbox
          label={t('Aposta reembolsada interrompe a sequência de vitórias/derrotas')}
          checked={settings.voidBreaksStreak}
          onChange={(v) => set('voidBreaksStreak', v)}
        />
      </div>
    </Section>
  );
}

function ApiKeys() {
  const { t } = useTranslation();
  const fmt = useFmt();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['api-keys'], queryFn: () => api.apiKeys.list() });
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [write, setWrite] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<ApiKey | null>(null);
  const create = useMutation({
    mutationFn: () =>
      api.apiKeys.create({ name: name.trim(), scopes: write ? ['read', 'write'] : ['read'] }),
    onSuccess: async (k) => {
      await queryClient.invalidateQueries({ queryKey: ['api-keys'] });
      setCreating(false);
      setName('');
      setWrite(false);
      setCreated(k.key);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const revoke = useMutation({
    mutationFn: (id: number) => api.apiKeys.revoke(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['api-keys'] });
      toast.success(t('Chave revogada.'));
      setRevoking(null);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Section
      title={t('Chaves de API')}
      text={t(
        'Necessárias apenas para acessos de fora desta máquina. Chamadas locais (127.0.0.1) não precisam de chave.',
      )}
      actions={
        <Button onClick={() => setCreating(true)} data-testid="add-api-key">
          <KeyRound size={15} /> {t('Nova chave')}
        </Button>
      }
    >
      {!data ? (
        <Skeleton className="h-20" />
      ) : data.data.length === 0 ? (
        <p className="text-sm text-mute">{t('Nenhuma chave criada.')}</p>
      ) : (
        <ul className="divide-y divide-line" data-testid="api-keys">
          {data.data.map((k) => (
            <li key={k.id} className="flex flex-wrap items-center gap-3 py-2.5">
              <div className="flex-1 min-w-0">
                <div
                  className={cx('font-medium truncate', k.revokedAt && 'text-mute line-through')}
                >
                  {k.name}
                </div>
                <div className="text-xs text-mute">
                  <code>{k.prefix}…</code> · {k.scopes.join(' + ')} ·{' '}
                  {t('criada em {{d}}', { d: fmt.date(k.createdAt) })}
                  {k.lastUsedAt && ` · ${t('último uso {{d}}', { d: fmt.dateTime(k.lastUsedAt) })}`}
                </div>
              </div>
              {k.revokedAt ? (
                <span className="text-xs text-neg">{t('Revogada')}</span>
              ) : (
                <Button size="sm" onClick={() => setRevoking(k)} data-testid="revoke-key">
                  {t('Revogar')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        title={t('Nova chave de API')}
        footer={
          <>
            <Button onClick={() => setCreating(false)}>{t('Cancelar')}</Button>
            <Button
              variant="primary"
              disabled={!name.trim()}
              loading={create.isPending}
              onClick={() => create.mutate()}
              data-testid="api-key-save"
            >
              {t('Criar chave')}
            </Button>
          </>
        }
      >
        <Field label={t('Nome')} required>
          {(p) => (
            <Input
              {...p}
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('Ex.: planilha de controle')}
              data-testid="api-key-name"
            />
          )}
        </Field>
        <div className="mt-3">
          <Checkbox
            label={t('Permitir escrita (criar, editar e excluir)')}
            checked={write}
            onChange={setWrite}
          />
        </div>
      </Modal>
      <Modal
        open={created !== null}
        onClose={() => setCreated(null)}
        title={t('Chave criada')}
        description={t('Copie agora: ela não será exibida novamente.')}
        footer={
          <Button variant="primary" onClick={() => setCreated(null)}>
            {t('Concluir')}
          </Button>
        }
      >
        <div className="flex gap-2">
          <Input
            readOnly
            value={created ?? ''}
            aria-label={t('Chave de API')}
            className="font-mono text-xs"
            data-testid="api-key-value"
          />
          <Button
            onClick={() => {
              void navigator.clipboard?.writeText(created ?? '');
              toast.success(t('Copiado.'));
            }}
          >
            <Copy size={14} /> {t('Copiar')}
          </Button>
        </div>
      </Modal>
      <Confirm
        open={revoking !== null}
        onClose={() => setRevoking(null)}
        onConfirm={() => revoking && revoke.mutate(revoking.id)}
        loading={revoke.isPending}
        title={t('Revogar chave')}
        text={t('Sistemas que usam "{{name}}" perderão acesso imediatamente.', {
          name: revoking?.name ?? '',
        })}
        confirmLabel={t('Revogar')}
      />
    </Section>
  );
}

function Deliveries({ hook, onClose }: { hook: Webhook | null; onClose: () => void }) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const { data } = useQuery({
    queryKey: ['webhook-deliveries', hook?.id],
    queryFn: () => api.webhooks.deliveries(hook!.id, { limit: 50 }),
    enabled: hook !== null,
  });
  return (
    <Drawer
      open={hook !== null}
      onClose={onClose}
      title={t('Entregas')}
      description={hook?.url}
      width="max-w-xl"
    >
      {!data ? (
        <Skeleton className="h-40" />
      ) : data.data.length === 0 ? (
        <p className="text-sm text-mute">{t('Nenhuma entrega registrada ainda.')}</p>
      ) : (
        <ul className="divide-y divide-line text-sm" data-testid="deliveries">
          {data.data.map((d) => (
            <li key={d.id} className="py-2 flex flex-wrap gap-x-3 gap-y-0.5">
              <span className={cx('font-medium', d.success ? 'text-pos' : 'text-neg')}>
                {d.success ? t('Sucesso') : t('Falha')}
              </span>
              <span>{d.event}</span>
              <span className="text-mute">{t('tentativa {{n}}', { n: d.attempt })}</span>
              <span className="text-mute">{d.statusCode ?? '—'}</span>
              <span className="text-mute ml-auto">{fmt.dateTime(d.createdAt)}</span>
              {d.error && <span className="basis-full text-xs text-neg break-all">{d.error}</span>}
            </li>
          ))}
        </ul>
      )}
    </Drawer>
  );
}

function Webhooks() {
  const { t } = useTranslation();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['webhooks'], queryFn: () => api.webhooks.list() });
  const [creating, setCreating] = useState(false);
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<string[]>([]);
  const [viewing, setViewing] = useState<Webhook | null>(null);
  const [removing, setRemoving] = useState<Webhook | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['webhooks'] });
  const act = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const all = data?.events ?? [];
  const create = () =>
    act.mutate(() =>
      api.webhooks
        .create({ url: url.trim(), events: events.length ? events : all })
        .then(async () => {
          await refresh();
          toast.success(t('Webhook criado.'));
          setCreating(false);
          setUrl('');
          setEvents([]);
        }),
    );
  return (
    <Section
      title={t('Webhooks')}
      text={t(
        'Envia um POST assinado (HMAC-SHA256 no cabeçalho X-StakeForge-Signature) a cada evento, com até 3 tentativas.',
      )}
      actions={
        <Button onClick={() => setCreating(true)} data-testid="add-webhook">
          <Plus size={15} /> {t('Novo webhook')}
        </Button>
      }
    >
      {!data ? (
        <Skeleton className="h-20" />
      ) : data.data.length === 0 ? (
        <p className="text-sm text-mute">{t('Nenhum webhook cadastrado.')}</p>
      ) : (
        <ul className="divide-y divide-line" data-testid="webhooks">
          {data.data.map((w) => (
            <li key={w.id} className="flex flex-wrap items-center gap-2 py-2.5">
              <div className="flex-1 min-w-0">
                <div className="font-medium truncate">{w.url}</div>
                <div className="text-xs text-mute truncate">{w.events.join(', ')}</div>
              </div>
              <Checkbox
                label={t('Ativo')}
                checked={w.active}
                onChange={(v) =>
                  act.mutate(() => api.webhooks.update(w.id, { active: v }).then(refresh))
                }
              />
              <Button
                size="sm"
                onClick={() =>
                  act.mutate(() =>
                    api.webhooks
                      .test(w.id)
                      .then((r) =>
                        r.success
                          ? toast.success(t('Teste entregue ({{s}}).', { s: r.statusCode }))
                          : toast.error(t('Teste falhou: {{e}}', { e: r.error ?? r.statusCode })),
                      ),
                  )
                }
                data-testid="webhook-test"
              >
                <Send size={14} /> {t('Testar')}
              </Button>
              <Button size="sm" onClick={() => setViewing(w)}>
                {t('Entregas')}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('Excluir webhook')}
                onClick={() => setRemoving(w)}
              >
                <Trash2 size={14} />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        title={t('Novo webhook')}
        footer={
          <>
            <Button onClick={() => setCreating(false)}>{t('Cancelar')}</Button>
            <Button
              variant="primary"
              disabled={!/^https?:\/\/.+/.test(url.trim())}
              loading={act.isPending}
              onClick={create}
              data-testid="webhook-save"
            >
              {t('Salvar')}
            </Button>
          </>
        }
      >
        <Field label="URL" required>
          {(p) => (
            <Input
              {...p}
              autoFocus
              type="url"
              placeholder="http://localhost:8080/hook"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              data-testid="webhook-url"
            />
          )}
        </Field>
        <fieldset className="mt-4">
          <legend className="text-xs font-medium text-mute mb-2">
            {t('Eventos (nenhum marcado = todos)')}
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {all.map((ev) => (
              <Checkbox
                key={ev}
                label={ev}
                checked={events.includes(ev)}
                onChange={(v) => setEvents((x) => (v ? [...x, ev] : x.filter((y) => y !== ev)))}
              />
            ))}
          </div>
        </fieldset>
      </Modal>
      <Deliveries hook={viewing} onClose={() => setViewing(null)} />
      <Confirm
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() =>
          removing &&
          act.mutate(() =>
            api.webhooks.remove(removing.id).then(async () => {
              await refresh();
              setRemoving(null);
            }),
          )
        }
        title={t('Excluir webhook')}
        text={t('As entregas para {{url}} param imediatamente.', { url: removing?.url ?? '' })}
        confirmLabel={t('Excluir')}
      />
    </Section>
  );
}

function Data() {
  const { t } = useTranslation();
  const toast = useToast();
  const { data: meta } = useQuery({ queryKey: ['meta'], queryFn: () => api.meta() });
  const jsonInput = useRef<HTMLInputElement>(null);
  const dbInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [pendingRestore, setPendingRestore] = useState<{ kind: 'json' | 'db'; file: File } | null>(
    null,
  );
  const act = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const done = async (msg: string) => {
    await queryClient.invalidateQueries();
    toast.success(msg);
  };
  const restore = () => {
    if (!pendingRestore) return;
    const { kind, file } = pendingRestore;
    act.mutate(async () => {
      if (kind === 'json') await api.backup.restore(JSON.parse(await file.text()));
      else await api.backup.restoreDb(await file.arrayBuffer());
      setPendingRestore(null);
      await done(t('Backup restaurado.'));
    });
  };
  const pick = (kind: 'json' | 'db') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) setPendingRestore({ kind, file });
  };
  return (
    <Section
      title={t('Dados e backup')}
      text={
        meta
          ? t('{{b}} bankrolls e {{count}} apostas neste banco local.', {
              b: meta.bankrolls,
              count: meta.bets,
            })
          : undefined
      }
    >
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() =>
            act.mutate(() =>
              api.backup
                .json()
                .then((j) =>
                  downloadBlob(
                    new Blob([JSON.stringify(j, null, 2)], { type: 'application/json' }),
                    `stakeforge-backup-${new Date().toISOString().slice(0, 10)}.json`,
                  ),
                ),
            )
          }
          data-testid="backup-json"
        >
          <Download size={15} /> {t('Backup JSON')}
        </Button>
        <Button
          onClick={() => download(api.backup.dbUrl(), 'stakeforge.db')}
          data-testid="backup-db"
        >
          <Database size={15} /> {t('Backup do banco (.db)')}
        </Button>
        <Button onClick={() => jsonInput.current?.click()} data-testid="restore-json">
          <Upload size={15} /> {t('Restaurar JSON')}
        </Button>
        <Button onClick={() => dbInput.current?.click()} data-testid="restore-db">
          <Upload size={15} /> {t('Restaurar .db')}
        </Button>
        <input
          ref={jsonInput}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={pick('json')}
          data-testid="restore-json-input"
        />
        <input
          ref={dbInput}
          type="file"
          accept=".db,.sqlite"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={pick('db')}
        />
      </div>
      <div className="mt-6 rounded-card border border-neg/40 bg-neg/5 p-4 flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-neg">{t('Apagar todos os dados')}</h3>
          <p className="text-sm text-mute">
            {t('Remove bankrolls, apostas, configurações e chaves. Faça um backup antes.')}
          </p>
        </div>
        <Button variant="danger" onClick={() => setStep(1)} data-testid="wipe">
          <Trash2 size={15} /> {t('Apagar tudo')}
        </Button>
      </div>
      <Confirm
        open={pendingRestore !== null}
        onClose={() => setPendingRestore(null)}
        onConfirm={restore}
        loading={act.isPending}
        title={t('Restaurar backup')}
        text={t('Os dados atuais serão substituídos por "{{f}}". Não dá para desfazer.', {
          f: pendingRestore?.file.name ?? '',
        })}
        confirmLabel={t('Restaurar')}
      />
      <Confirm
        open={step === 1}
        onClose={() => setStep(0)}
        onConfirm={() => setStep(2)}
        title={t('Apagar todos os dados?')}
        text={t('Tudo o que está no banco local será removido permanentemente.')}
        confirmLabel={t('Continuar')}
      />
      <Confirm
        open={step === 2}
        onClose={() => setStep(0)}
        onConfirm={() =>
          act.mutate(async () => {
            await api.backup.wipe();
            setStep(0);
            await done(t('Todos os dados foram apagados.'));
          })
        }
        loading={act.isPending}
        title={t('Confirmação final')}
        text={t('Digite APAGAR TUDO para confirmar.')}
        typeToConfirm="APAGAR TUDO"
        confirmLabel={t('Apagar definitivamente')}
      />
    </Section>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const { data } = useQuery({ queryKey: ['settings'], queryFn: () => api.settings.get() });
  return (
    <>
      <PageHeader title={t('Configurações')} />
      <div className="space-y-4 max-w-5xl">
        {data ? <Preferences settings={data} /> : <Skeleton className="h-56 rounded-card" />}
        <ApiKeys />
        <Webhooks />
        <Data />
        <p className="text-xs text-mute flex items-center gap-1.5">
          <WebhookIcon size={13} aria-hidden /> {t('Documentação da API em')}{' '}
          <a className="text-link underline" href="/api/docs" target="_blank" rel="noreferrer">
            /api/docs
          </a>
        </p>
      </div>
    </>
  );
}
