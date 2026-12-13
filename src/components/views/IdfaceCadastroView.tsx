import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  MessageCircle,
  RefreshCw,
  Search,
  UserCheck,
  UserPlus,
  ArrowUpRight,
} from 'lucide-react';
import { Client } from '../../types';
import {
  buildWhatsAppDirectUrl,
  copyTextToClipboard,
  getIdfaceStatusMeta,
  isIdfaceCadastroConcluded,
} from '../../lib/idfaceClient';

interface IdfaceCadastroViewProps {
  clients: Client[];
  onAddClient: (c: Omit<Client, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Client | null>;
  onGenerateIdfaceCadastro: (client: Client) => Promise<{
    client: Client;
    cadastroId: string;
    link: string;
    status: string;
  }>;
  onSyncIdface: (
    clientId?: string,
    forceRefresh?: boolean
  ) => Promise<{ updatedClientsCount: number; updatedSalesCount: number }>;
  onOpenClientProfile: (clientName: string) => void;
  onShowToast: (msg: string, type?: 'success' | 'error') => void;
}

type CadastroFilter = 'all' | 'verified' | 'pending' | 'unsent';

export function IdfaceCadastroView({
  clients,
  onAddClient,
  onGenerateIdfaceCadastro,
  onSyncIdface,
  onOpenClientProfile,
  onShowToast,
}: IdfaceCadastroViewProps) {
  const [mode, setMode] = useState<'existing' | 'new'>(clients.length > 0 ? 'existing' : 'new');
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [newName, setNewName] = useState('');
  const [newCpf, setNewCpf] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [syncingClientId, setSyncingClientId] = useState<string | null>(null);
  const [generatingRowId, setGeneratingRowId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<CadastroFilter>('all');
  const [latestGenerated, setLatestGenerated] = useState<{
    client: Client;
    link: string;
    status: string;
  } | null>(null);

  const realClients = useMemo(
    () =>
      [...clients]
        .filter((c) => c.name && c.name.trim())
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [clients]
  );

  const stats = useMemo(() => {
    let verified = 0;
    let pending = 0;
    let unsent = 0;
    realClients.forEach((c) => {
      if (isIdfaceCadastroConcluded(c.idfaceStatus)) verified += 1;
      else if (c.idfaceCadastroId || c.idfaceCadastroLink) pending += 1;
      else unsent += 1;
    });
    return { total: realClients.length, verified, pending, unsent };
  }, [realClients]);

  const filteredClients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return realClients.filter((c) => {
      const isVerified = isIdfaceCadastroConcluded(c.idfaceStatus);
      const hasSent = Boolean(c.idfaceCadastroId || c.idfaceCadastroLink);
      if (statusFilter === 'verified' && !isVerified) return false;
      if (statusFilter === 'pending' && (isVerified || !hasSent)) return false;
      if (statusFilter === 'unsent' && hasSent) return false;

      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        Boolean(c.cpf && c.cpf.toLowerCase().includes(q)) ||
        Boolean(c.phone && c.phone.toLowerCase().includes(q))
      );
    });
  }, [realClients, searchTerm, statusFilter]);

  const handleSyncAll = async () => {
    setIsSyncingAll(true);
    try {
      const res = await onSyncIdface(undefined, true);
      onShowToast(
        res.updatedClientsCount > 0
          ? `${res.updatedClientsCount} cadastro(s) atualizado(s) com o IDface!`
          : 'Cadastros sincronizados com o IDface.'
      );
    } catch (err: any) {
      onShowToast(err?.message || 'Erro ao sincronizar cadastros no IDface.', 'error');
    } finally {
      setIsSyncingAll(false);
    }
  };

  const handleGenerateExisting = async (client: Client) => {
    setGeneratingRowId(client.id);
    setIsGenerating(true);
    try {
      const res = await onGenerateIdfaceCadastro(client);
      if (res.link) {
        await copyTextToClipboard(res.link);
        setCopiedId(res.client.id);
        setTimeout(() => setCopiedId(null), 2500);
      }
      setLatestGenerated({ client: res.client, link: res.link, status: res.status });
      onShowToast('Link de pré-cadastro IDface gerado e copiado!');
    } catch (err: any) {
      onShowToast(err?.message || 'Não foi possível gerar o link IDface.', 'error');
    } finally {
      setGeneratingRowId(null);
      setIsGenerating(false);
    }
  };

  const handleGenerateNew = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) {
      onShowToast('Informe o nome completo do cliente.', 'error');
      return;
    }
    setIsGenerating(true);
    try {
      const existingByName = realClients.find(
        (c) => c.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      let target = existingByName;
      if (!target) {
        const created = await onAddClient({
          name: cleanName,
          cpf: newCpf.trim() || undefined,
          phone: newPhone.trim(),
          email: newEmail.trim() || undefined,
        });
        if (!created) {
          onShowToast('Não foi possível cadastrar o cliente.', 'error');
          return;
        }
        target = created;
      }
      const res = await onGenerateIdfaceCadastro(target);
      if (res.link) {
        await copyTextToClipboard(res.link);
        setCopiedId(res.client.id);
        setTimeout(() => setCopiedId(null), 2500);
      }
      setLatestGenerated({ client: res.client, link: res.link, status: res.status });
      setNewName('');
      setNewCpf('');
      setNewPhone('');
      setNewEmail('');
      onShowToast('Cliente salvo e link IDface gerado e copiado!');
    } catch (err: any) {
      onShowToast(err?.message || 'Erro ao criar pré-cadastro no IDface.', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 animate-view-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Cadastro · IDface
          </h1>
          <p className="text-xs sm:text-[13px] text-zinc-400 mt-0.5">
            Envie links de pré-cadastro exigindo endereço e renda e sincronize os dados verificados.
          </p>
        </div>

        <button
          type="button"
          disabled={isSyncingAll}
          onClick={handleSyncAll}
          className="h-11 px-4 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap"
        >
          <RefreshCw size={14} className={isSyncingAll ? 'animate-spin' : ''} />
          <span>{isSyncingAll ? 'Sincronizando...' : 'Sincronizar IDface'}</span>
        </button>
      </div>

      {/* Resumo limpo */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-4">
          <span className="text-xs text-zinc-400 block">Clientes na Carteira</span>
          <strong className="text-2xl font-semibold text-white tabular-nums mt-1 block">
            {stats.total}
          </strong>
        </div>
        <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-4">
          <span className="text-xs text-zinc-400 block">Verificados IDface</span>
          <strong className="text-2xl font-semibold text-emerald-400 tabular-nums mt-1 block">
            {stats.verified}
          </strong>
        </div>
        <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-4">
          <span className="text-xs text-zinc-400 block">Aguardando Cliente</span>
          <strong className="text-2xl font-semibold text-amber-300 tabular-nums mt-1 block">
            {stats.pending}
          </strong>
        </div>
        <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-4">
          <span className="text-xs text-zinc-400 block">Sem Pré-Cadastro</span>
          <strong className="text-2xl font-semibold text-zinc-300 tabular-nums mt-1 block">
            {stats.unsent}
          </strong>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Gerador de Link de Pré-Cadastro */}
        <section className="lg:col-span-5 bg-[#121215] border border-white/[0.08] rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
            <div>
              <h2 className="text-sm font-semibold text-white">Gerar Link de Pré-Cadastro</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Exige comprovante de endereço e renda no IDface
              </p>
            </div>
            <Link2 size={16} className="text-zinc-400 shrink-0" />
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#09090B] rounded-xl border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setMode('existing')}
              className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'existing' ? 'bg-white text-[#09090B]' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Cliente Cadastrado
            </button>
            <button
              type="button"
              onClick={() => setMode('new')}
              className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'new' ? 'bg-white text-[#09090B]' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Novo Cliente
            </button>
          </div>

          {mode === 'existing' ? (
            <div className="space-y-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-zinc-300">Selecionar Cliente</label>
                <select
                  value={selectedClientId}
                  onChange={(e) => setSelectedClientId(e.target.value)}
                  className="fintech-input bg-[#09090B]"
                >
                  <option value="">Escolha um cliente da carteira...</option>
                  {realClients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.cpf ? `(${c.cpf})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={isGenerating || !selectedClientId}
                onClick={() => {
                  const target = realClients.find((c) => c.id === selectedClientId);
                  if (target) void handleGenerateExisting(target);
                }}
                className="w-full h-11 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Link2 size={14} />
                <span>{isGenerating ? 'Gerando Link...' : 'Gerar e Copiar Link IDface'}</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleGenerateNew} className="space-y-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-zinc-300">Nome Completo *</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ex: João da Silva"
                  className="fintech-input"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-300">CPF</label>
                  <input
                    type="text"
                    value={newCpf}
                    onChange={(e) => setNewCpf(e.target.value)}
                    placeholder="000.000.000-00"
                    className="fintech-input"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-zinc-300">WhatsApp</label>
                  <input
                    type="text"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="(00) 00000-0000"
                    className="fintech-input"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-zinc-300">E-mail</label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="cliente@email.com"
                  className="fintech-input"
                />
              </div>
              <button
                type="submit"
                disabled={isGenerating}
                className="w-full h-11 rounded-xl bg-white hover:bg-zinc-200 text-[#09090B] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                <UserPlus size={14} />
                <span>
                  {isGenerating ? 'Salvando e Gerando...' : 'Cadastrar e Copiar Link IDface'}
                </span>
              </button>
            </form>
          )}

          {latestGenerated && latestGenerated.link && (
            <div className="pt-4 border-t border-white/[0.08] space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-white truncate">
                  {latestGenerated.client.name}
                </span>
                <span className="text-emerald-400 font-medium shrink-0">Link copiado</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={latestGenerated.link}
                  className="w-full h-10 bg-[#09090B] border border-white/[0.10] rounded-lg px-3 font-mono text-[11px] text-zinc-200 outline-none select-all"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await copyTextToClipboard(latestGenerated.link);
                    setCopiedId('latest');
                    onShowToast('Link IDface copiado!');
                    setTimeout(() => setCopiedId(null), 2000);
                  }}
                  className="h-10 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  {copiedId === 'latest' ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                  <span>Copiar</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={buildWhatsAppDirectUrl(
                    latestGenerated.client.phone,
                    `Olá ${latestGenerated.client.name}! Para concluir seu pré-cadastro com segurança, acesse o link abaixo:\n\n${latestGenerated.link}`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <MessageCircle size={14} />
                  <span>WhatsApp</span>
                </a>
                <a
                  href={latestGenerated.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-zinc-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ExternalLink size={13} />
                  <span>Abrir Link</span>
                </a>
              </div>
            </div>
          )}
        </section>

        {/* Lista de Cadastros */}
        <section className="lg:col-span-7 bg-[#121215] border border-white/[0.08] rounded-2xl overflow-hidden flex flex-col">
          <div className="p-4 sm:p-5 border-b border-white/[0.08] flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-white">Clientes &amp; Verificações</h2>
              <div className="flex items-center gap-1 p-1 bg-[#09090B] rounded-xl border border-white/[0.08] overflow-x-auto">
                {(
                  [
                    { id: 'all', label: 'Todos' },
                    { id: 'verified', label: 'Verificados' },
                    { id: 'pending', label: 'Pendentes' },
                    { id: 'unsent', label: 'Não Enviados' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      statusFilter === tab.id
                        ? 'bg-white text-[#09090B]'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <Search
                size={14}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar cliente por nome, CPF ou telefone..."
                className="h-10 w-full bg-[#09090B] border border-white/[0.08] focus:border-white/25 rounded-xl pl-9 pr-3 text-xs text-white placeholder:text-zinc-500 outline-none"
              />
            </div>
          </div>

          {filteredClients.length === 0 ? (
            <div className="p-10 text-center flex flex-col items-center gap-2">
              <UserCheck size={28} className="text-zinc-500" />
              <p className="text-sm font-medium text-zinc-200">Nenhum cliente encontrado</p>
              <p className="text-xs text-zinc-500">
                Ajuste o filtro ou gere um novo link de pré-cadastro ao lado.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {filteredClients.map((client) => {
                const meta = getIdfaceStatusMeta(client.idfaceStatus, 'cadastro');
                const statusColorClass =
                  meta.tone === 'success'
                    ? 'text-emerald-400'
                    : meta.tone === 'warning'
                      ? 'text-amber-300'
                      : meta.tone === 'danger'
                        ? 'text-red-400'
                        : 'text-zinc-400';
                const isBusyGen = generatingRowId === client.id;
                const isBusySync = syncingClientId === client.id;
                const hasLink = Boolean(client.idfaceCadastroLink);
                const whatsappUrl = hasLink
                  ? buildWhatsAppDirectUrl(
                      client.phone,
                      `Olá ${client.name}! Segue o link para finalizar seu pré-cadastro com segurança:\n\n${client.idfaceCadastroLink}`
                    )
                  : '';

                return (
                  <div
                    key={client.id}
                    className="p-4 hover:bg-white/[0.02] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => onOpenClientProfile(client.name)}
                          className="text-sm font-semibold text-white hover:underline text-left truncate cursor-pointer flex items-center gap-1"
                        >
                          <span className="truncate">{client.name}</span>
                          <ArrowUpRight size={13} className="text-zinc-500 shrink-0" />
                        </button>
                        <span aria-hidden="true" className="text-zinc-600">
                          ·
                        </span>
                        <span className={`text-xs font-medium ${statusColorClass}`}>
                          {meta.label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400 mt-1 tabular-nums">
                        <span>{client.cpf ? `CPF ${client.cpf}` : 'CPF pendente'}</span>
                        {client.phone && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{client.phone}</span>
                          </>
                        )}
                        {client.income && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-zinc-300">Renda: {client.income}</span>
                          </>
                        )}
                      </div>
                      {client.address && (
                        <p className="text-xs text-zinc-500 mt-0.5 truncate">{client.address}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isBusyGen}
                        onClick={() => void handleGenerateExisting(client)}
                        className="h-9 px-3 rounded-lg bg-white hover:bg-zinc-200 text-[#09090B] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Link2 size={12} />
                        <span>{isBusyGen ? 'Gerando...' : hasLink ? 'Novo Link' : 'Gerar Link'}</span>
                      </button>

                      {hasLink && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await copyTextToClipboard(client.idfaceCadastroLink!);
                              setCopiedId(client.id);
                              onShowToast('Link copiado!');
                              setTimeout(() => setCopiedId(null), 2000);
                            }}
                            className="h-9 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-zinc-100 text-xs font-medium flex items-center gap-1 cursor-pointer"
                            title="Copiar link IDface"
                          >
                            {copiedId === client.id ? (
                              <Check size={12} className="text-emerald-400" />
                            ) : (
                              <Copy size={12} />
                            )}
                            <span>Copiar</span>
                          </button>

                          <a
                            href={whatsappUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-9 px-2.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                            title="Enviar pelo WhatsApp"
                          >
                            <MessageCircle size={12} />
                            <span>WhatsApp</span>
                          </a>
                        </>
                      )}

                      {!client.id.startsWith('legacy::') && (
                        <button
                          type="button"
                          disabled={isBusySync}
                          onClick={async () => {
                            setSyncingClientId(client.id);
                            try {
                              const res = await onSyncIdface(client.id, true);
                              onShowToast(
                                res.updatedClientsCount > 0
                                  ? 'Dados do cliente atualizados!'
                                  : 'Cadastro sincronizado.'
                              );
                            } catch (err: any) {
                              onShowToast(err?.message || 'Erro ao sincronizar.', 'error');
                            } finally {
                              setSyncingClientId(null);
                            }
                          }}
                          className="h-9 w-9 rounded-lg bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] text-zinc-200 flex items-center justify-center cursor-pointer disabled:opacity-50"
                          title="Sincronizar este cliente no IDface"
                          aria-label="Sincronizar cliente"
                        >
                          <RefreshCw size={13} className={isBusySync ? 'animate-spin' : ''} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
