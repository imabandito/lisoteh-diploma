import { Trash2, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'

import { KIND_STYLES } from './kindStyles'
import type {
  BuilderFlowNode,
  GenericNodeData,
  GithubConnectorConfig,
  ProviderConfig,
  TranslatorConfig,
  TranslatorEngine,
} from '@/types/workflow'

// -----------------------------------------------------------------------------

interface ConfigSidebarProps {
  node: BuilderFlowNode | null
  onPatch: (id: string, patch: Partial<GenericNodeData>) => void
  onClose: () => void
  onDelete: (id: string) => void
}

const LANGUAGES: ReadonlyArray<{ code: string; label: string }> = [
  { code: 'en', label: 'English (en)' },
  { code: 'uk', label: 'Ukrainian (uk)' },
  { code: 'de', label: 'German (de)' },
  { code: 'fr', label: 'French (fr)' },
  { code: 'es', label: 'Spanish (es)' },
  { code: 'it', label: 'Italian (it)' },
  { code: 'pt', label: 'Portuguese (pt)' },
  { code: 'pl', label: 'Polish (pl)' },
  { code: 'ja', label: 'Japanese (ja)' },
  { code: 'zh', label: 'Chinese (zh)' },
]

// -----------------------------------------------------------------------------

export function ConfigSidebar({
  node,
  onPatch,
  onClose,
  onDelete,
}: ConfigSidebarProps) {
  if (!node) return null

  const kindStyle = KIND_STYLES[node.data.kind]
  const KindIcon = kindStyle.Icon

  const patchConfig = (next: ProviderConfig) =>
    onPatch(node.id, { config: { ...node.data.config, ...next } })

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l bg-card/30">
      <header className="flex items-start justify-between gap-2 border-b p-4">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`grid size-9 shrink-0 place-items-center rounded-lg ${kindStyle.iconClass}`}
          >
            <KindIcon className="size-4" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {kindStyle.label}
            </span>
            <h3 className="truncate text-sm font-semibold">
              {node.data.provider ?? 'No provider selected'}
            </h3>
            <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
              {node.id}
            </p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onClose}
          aria-label="Close config panel"
        >
          <X />
        </Button>
      </header>

      <div className="flex-1 overflow-y-auto p-4">
        <ProviderForm node={node} onConfigChange={patchConfig} />
      </div>

      <footer className="border-t p-4">
        <Button
          variant="destructive"
          size="sm"
          className="w-full"
          onClick={() => onDelete(node.id)}
        >
          <Trash2 />
          Delete node
        </Button>
      </footer>
    </aside>
  )
}

// -----------------------------------------------------------------------------
// Provider-specific sub-forms. Add new providers by adding a new branch here;
// no other file needs to change.
// -----------------------------------------------------------------------------

interface ProviderFormProps {
  node: BuilderFlowNode
  onConfigChange: (patch: ProviderConfig) => void
}

function ProviderForm({ node, onConfigChange }: ProviderFormProps) {
  if (!node.data.provider) {
    return (
      <p className="rounded-lg border border-dashed bg-muted/30 px-3 py-4 text-center text-sm text-muted-foreground">
        Pick a provider in the dropdown inside the node, then configure it
        here.
      </p>
    )
  }

  if (
    (node.data.kind === 'source' || node.data.kind === 'target') &&
    node.data.provider === 'github'
  ) {
    return (
      <GithubConnectorFields
        kind={node.data.kind}
        config={node.data.config as GithubConnectorConfig}
        onChange={(patch) => onConfigChange(patch as ProviderConfig)}
      />
    )
  }

  if (
    (node.data.kind === 'source' || node.data.kind === 'target') &&
    node.data.provider === 'mock'
  ) {
    return <MockConnectorNotice kind={node.data.kind} />
  }

  if (node.data.kind === 'processor' && node.data.provider === 'translator') {
    return (
      <TranslatorFields
        config={node.data.config as TranslatorConfig}
        onChange={(patch) => onConfigChange(patch as ProviderConfig)}
      />
    )
  }

  return (
    <p className="text-sm text-muted-foreground">
      No editor available for{' '}
      <code className="font-mono">{node.data.kind}/{node.data.provider}</code>{' '}
      yet.
    </p>
  )
}

// ---- GitHub connector (source or target) ----------------------------------

interface GithubConnectorFieldsProps {
  kind: 'source' | 'target'
  config: GithubConnectorConfig
  onChange: (patch: GithubConnectorConfig) => void
}

function GithubConnectorFields({
  kind,
  config,
  onChange,
}: GithubConnectorFieldsProps) {
  return (
    <section className="flex flex-col gap-3">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        GitHub {kind === 'source' ? 'source' : 'target'}
      </h4>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="repo-url">Repository URL</Label>
        <Input
          id="repo-url"
          placeholder="https://github.com/owner/repo"
          autoComplete="off"
          spellCheck={false}
          value={config.repoUrl ?? ''}
          onChange={(e) => onChange({ repoUrl: e.target.value })}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="branch">Branch</Label>
        <Input
          id="branch"
          placeholder="main"
          autoComplete="off"
          spellCheck={false}
          value={config.branch ?? ''}
          onChange={(e) => onChange({ branch: e.target.value })}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="file-path">File path</Label>
        <Input
          id="file-path"
          placeholder={
            kind === 'source'
              ? 'locales/en/strings.json'
              : 'locales/uk/strings.json'
          }
          autoComplete="off"
          spellCheck={false}
          value={config.filePath ?? ''}
          onChange={(e) => onChange({ filePath: e.target.value })}
        />
        <p className="text-xs text-muted-foreground">
          MVP: one JSON file. Glob patterns coming later.
        </p>
      </div>

      <Separator className="my-1" />

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="access-token">Access Token</Label>
        <Input
          id="access-token"
          type="password"
          placeholder="ghp_…"
          autoComplete="off"
          spellCheck={false}
          value={config.accessToken ?? ''}
          onChange={(e) => onChange({ accessToken: e.target.value })}
        />
        <p className="text-xs text-muted-foreground">
          Stored on the workflow row (RLS-scoped). Move to a secret store
          before production.
        </p>
      </div>
    </section>
  )
}

interface MockConnectorNoticeProps {
  kind: 'source' | 'target'
}

function MockConnectorNotice({ kind }: MockConnectorNoticeProps) {
  return (
    <section className="flex flex-col gap-2">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Mock {kind}
      </h4>
      <p className="rounded-lg border border-dashed bg-muted/30 px-3 py-3 text-sm text-muted-foreground">
        {kind === 'source'
          ? 'Emits a small fixture JSON with greeting / farewell / title keys. No credentials required.'
          : 'Captures the processed JSON into the execution output without writing anywhere. Use it to test the engine end-to-end.'}
      </p>
    </section>
  )
}

// ---- Translator processor --------------------------------------------------

interface TranslatorFieldsProps {
  config: TranslatorConfig
  onChange: (patch: TranslatorConfig) => void
}

const ENGINE_OPTIONS: ReadonlyArray<{ value: TranslatorEngine; label: string }> =
  [
    { value: 'mock', label: 'Mock (offline)' },
    { value: 'deepl', label: 'DeepL' },
    { value: 'openai', label: 'OpenAI' },
  ]

function TranslatorFields({ config, onChange }: TranslatorFieldsProps) {
  return (
    <section className="flex flex-col gap-3">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Translation
      </h4>

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="source-language">Source</Label>
          <Select
            value={config.sourceLanguage ?? ''}
            onValueChange={(v) => onChange({ sourceLanguage: v })}
          >
            <SelectTrigger id="source-language">
              <SelectValue placeholder="Select" />
            </SelectTrigger>
            <SelectContent>
              {LANGUAGES.map((l) => (
                <SelectItem key={l.code} value={l.code}>
                  {l.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="target-language">Target</Label>
          <Select
            value={config.targetLanguage ?? ''}
            onValueChange={(v) => onChange({ targetLanguage: v })}
          >
            <SelectTrigger id="target-language">
              <SelectValue placeholder="Select" />
            </SelectTrigger>
            <SelectContent>
              {LANGUAGES.map((l) => (
                <SelectItem key={l.code} value={l.code}>
                  {l.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="translator-engine">Engine</Label>
        <Select
          value={config.engine ?? 'mock'}
          onValueChange={(v) => onChange({ engine: v as TranslatorEngine })}
        >
          <SelectTrigger id="translator-engine">
            <SelectValue placeholder="Select" />
          </SelectTrigger>
          <SelectContent>
            {ENGINE_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Mock prefixes each string with the target locale. DeepL and OpenAI
          read their keys from Edge Function secrets.
        </p>
      </div>
    </section>
  )
}
