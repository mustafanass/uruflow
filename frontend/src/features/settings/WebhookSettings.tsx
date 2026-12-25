import { useState } from 'react'

import {
  KeyRound,
  Link2,
  RadioTower,
  ShieldCheck,
  ShieldX,
  Webhook,
} from 'lucide-react'

import { api } from '@/shared/api'
import { useLoad, useWorkspace } from '@/shared/hooks'
import type { WebhookSecret, WebhookSettings as Settings } from '@/shared/types'
import {
  Code,
  ErrorState,
  Modal,
  SettingRow,
  Spinner,
  Switch,
} from '@/shared/ui'
import { RelativeTime } from '@/shared/ui/RelativeTime'
import { time } from '@/shared/utils'

import { WebhookCertificate } from './WebhookCertificate'
import { WebhookListener } from './WebhookListener'

type Editor = 'listener' | 'certificate'

const url = '/api/settings/webhook'

export function WebhookSettings() {
  const { confirm } = useWorkspace()
  const { data, error, reload, setData } = useLoad<Settings>(url)
  const [editing, setEditing] = useState<Editor | null>(null)
  const [secret, setSecret] = useState('')
  if (error) return <ErrorState message={error} retry={reload} />
  if (!data) return <Spinner />
  const settings = data
  function toggle() {
    confirm({
      title: settings.enabled ? 'Stop receiving pushes' : 'Receive pushes',
      description: settings.enabled
        ? 'Git providers receive an error for every push until deliveries are turned back on. Project branch settings stay as they are.'
        : 'Signed pushes start releases again for every enabled project branch.',
      label: settings.enabled ? 'Stop deliveries' : 'Receive pushes',
      danger: settings.enabled,
      success: settings.enabled
        ? 'Push deliveries stopped'
        : 'Push deliveries enabled',
      run: async () =>
        setData(
          await api<Settings>(url, {
            method: 'PUT',
            body: {
              revision: settings.revision,
              enabled: !settings.enabled,
              host: settings.host,
              port: settings.port,
              path: settings.path,
              tls: settings.tls,
            },
          }),
        ),
    })
  }
  function regenerate() {
    confirm({
      title: 'Regenerate webhook secret',
      description:
        'The new secret is shown once. The current secret keeps working for 24 hours so every repository webhook can be updated.',
      label: 'Regenerate secret',
      success: 'Webhook secret regenerated',
      run: async () => {
        const result = await api<WebhookSecret>(url + '/secret', {
          method: 'POST',
          body: { revision: settings.revision },
        })
        setData(result.settings)
        setSecret(result.secret)
      },
    })
  }
  return (
    <>
      <div className="panel setting-rows">
        <SettingRow
          icon={Webhook}
          title="Receive pushes"
          detail="A signed push from GitHub or GitLab deploys the projects that follow its branch."
        >
          <Switch
            label="Receive pushes"
            checked={settings.enabled}
            onChange={toggle}
          />
        </SettingRow>
        <SettingRow
          icon={Link2}
          title="Webhook URL"
          detail="Add it to each repository."
        >
          <Code value={settings.endpoint} copy />
        </SettingRow>
        <SettingRow
          icon={KeyRound}
          title="Secret"
          detail={
            <>
              Ends in <code>{settings.secret_hint}</code>, created{' '}
              <RelativeTime value={settings.secret_at} />.
              {settings.previous_until &&
                ` The previous one works until ${time(settings.previous_until)}.`}
            </>
          }
        >
          <button className="button small" onClick={regenerate}>
            Regenerate
          </button>
        </SettingRow>
        <SettingRow
          icon={RadioTower}
          title="Listener"
          detail={listenerText(settings)}
        >
          <button
            className="button small"
            onClick={() => setEditing('listener')}
          >
            Edit
          </button>
        </SettingRow>
        {settings.tls && (
          <SettingRow
            icon={ShieldCheck}
            title="Certificate"
            detail={certificateText(settings)}
          >
            <button
              className="button small"
              onClick={() => setEditing('certificate')}
            >
              Change
            </button>
          </SettingRow>
        )}
        {settings.rejection && (
          <SettingRow
            icon={ShieldX}
            title="Last rejected push"
            detail={
              <>
                {settings.rejection.reason},{' '}
                {settings.rejection.provider || 'unknown provider'},{' '}
                <RelativeTime value={settings.rejection.at} />
              </>
            }
          />
        )}
      </div>
      {editing === 'listener' && (
        <WebhookListener
          settings={settings}
          saved={setData}
          onClose={() => setEditing(null)}
        />
      )}
      {editing === 'certificate' && (
        <WebhookCertificate
          settings={settings}
          saved={setData}
          onClose={() => setEditing(null)}
        />
      )}
      {secret && (
        <Modal title="New webhook secret" onClose={() => setSecret('')}>
          <p className="modal-description">
            Copy it now and paste it into each repository webhook. It is not
            shown again.
          </p>
          <Code value={secret} copy />
          <div className="modal-actions">
            <button
              className="button primary"
              data-autofocus
              onClick={() => setSecret('')}
            >
              Done
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}

function listenerText({ host, port, tls }: Settings) {
  return `Port ${port} over ${tls ? 'HTTPS' : 'HTTP'}` + (host && ' on ' + host)
}

function certificateText({ certificate }: Settings) {
  if (!certificate) {
    return "The server's own certificate"
  }
  const name =
    certificate.subject || certificate.names.join(', ') || 'Custom certificate'
  return name + ', expires ' + time(certificate.expires_at)
}
