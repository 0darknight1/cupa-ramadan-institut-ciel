'use client';
import Link from '@/components/site-link';
import { useState } from 'react';
import { ArrowUpRight, BookOpen, Plus, Save, Trash2, Upload } from 'lucide-react';
import { Modal, Notice, useCup } from '@/components/cup-ui';
import { apiFetch } from '@/api';
import { siteUrl } from '@/urls';
import type { HistoryEdition, Lang, Text3 } from '@/lib/types';

export default function AdminHistory({
  busy,
  mutate,
}: {
  busy: boolean;
  mutate: (payload: Record<string, unknown>) => Promise<boolean>;
}) {
  const { cup, t, notify } = useCup();
  const [intro, setIntro] = useState<Text3>(() => structuredClone(cup.settings.intro));
  const [history, setHistory] = useState<HistoryEdition[]>(() => structuredClone(cup.settings.history));
  const [dirty, setDirty] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [uploadErr, setUploadErr] = useState('');

  function edit(id: string, update: Partial<HistoryEdition>) {
    setHistory(rows => rows.map(row => (row.id === id ? { ...row, ...update } : row)));
    setDirty(true);
  }

  async function handleUpload(editionId: string, file: File) {
    setUploadingId(editionId);
    setUploadErr('');
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await apiFetch('/api/admin/upload', { method: 'POST', body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw Error(data.error || t.error);
      setFailedImages(rows => rows.filter(id => id !== editionId));
      edit(editionId, { image: data.url });
      notify(t.saved);
    } catch (err) {
      setUploadErr(err instanceof Error ? err.message : t.error);
    } finally {
      setUploadingId(null);
    }
  }

  return (
    <form
      className="panel admin-form admin-history"
      onSubmit={async event => {
        event.preventDefault();
        if (await mutate({ action: 'history', intro, history })) {
          setDirty(false);
          notify(t.historySaved);
        }
      }}
    >
      <div className="admin-history-heading">
        <div>
          <span className="eyebrow">RAMADAN CUP</span>
          <h2>
            <BookOpen size={24} />
            {t.manageHistory}
          </h2>
        </div>
        <Link className="arrow-link" href="/histoire">
          {t.viewHistory}
          <ArrowUpRight size={14} />
        </Link>
      </div>
      <p className="form-help">{t.historyAdminIntro}</p>
      {uploadErr && <Notice tone="error">{uploadErr}</Notice>}
      <TranslationFields
        title={t.introText}
        value={intro}
        onChange={value => {
          setIntro(value);
          setDirty(true);
        }}
      />
      <h3>{t.history}</h3>
      <div className="history-admin-editions">
        {history.map((edition, index) => {
          const previewSrc = edition.image
            ? edition.image.startsWith('/')
              ? siteUrl(edition.image)
              : edition.image
            : '';
          return (
            <article className="history-admin-edition" key={edition.id}>
              <div className="history-admin-edition-heading">
                <span>{String(index + 1).padStart(2, '0')}</span>
                <h4>{edition.title || t.newEdition}</h4>
                <button
                  className="icon-btn red-text"
                  type="button"
                  aria-label={`${t.removeEdition} ${edition.title}`}
                  onClick={() => setRemoving(edition.id)}
                  disabled={busy}
                >
                  <Trash2 size={16} />
                </button>
              </div>
              <div className="form-grid">
                <label className="field">
                  <span>{t.editionYear} *</span>
                  <input
                    required
                    maxLength={60}
                    value={edition.title}
                    onChange={event => edit(edition.id, { title: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>{t.championName}</span>
                  <input
                    maxLength={100}
                    value={edition.champion ?? ''}
                    onChange={event => edit(edition.id, { champion: event.target.value })}
                  />
                </label>
              </div>
              <TranslationFields
                title={t.introText}
                value={edition.text}
                onChange={value => edit(edition.id, { text: value })}
              />
              <div className="history-upload-row">
                <label className="field">
                  <span>{t.imageUrl}</span>
                  <input
                    type="text"
                    placeholder="https://... ou téléverser"
                    maxLength={500}
                    value={edition.image}
                    onChange={event => {
                      setFailedImages(rows => rows.filter(id => id !== edition.id));
                      edit(edition.id, { image: event.target.value });
                    }}
                  />
                </label>
                <label className="btn btn-ghost upload-label">
                  <Upload size={15} />
                  {uploadingId === edition.id ? t.sending : t.uploadPhoto}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    disabled={busy || uploadingId !== null}
                    onChange={e => {
                      const file = e.target.files?.[0];
                      if (file) void handleUpload(edition.id, file);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              {previewSrc && !failedImages.includes(edition.id) && (
                <img
                  className="history-image-preview"
                  src={previewSrc}
                  alt={`${t.edition} ${edition.title}`}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={() => setFailedImages(rows => [...rows, edition.id])}
                />
              )}
              {failedImages.includes(edition.id) && <Notice tone="warning">{t.imageFailed}</Notice>}
            </article>
          );
        })}
      </div>
      <button
        className="btn btn-ghost"
        type="button"
        disabled={busy || history.length >= 30}
        onClick={() => {
          setHistory(rows => [
            ...rows,
            { id: crypto.randomUUID(), title: '', image: '', champion: '', text: { fr: '', en: '', ar: '' } },
          ]);
          setDirty(true);
        }}
      >
        <Plus size={16} />
        {t.addEdition}
      </button>
      <div className="form-footer">
        <span>{dirty ? t.unsavedHistory : t.historyAdminIntro.split('.')[0]}</span>
        <button className="btn btn-red" disabled={busy}>
          <Save size={16} />
          {t.save}
        </button>
      </div>
      {removing && (
        <Modal title={t.removeEdition} onClose={() => setRemoving(null)}>
          <p className="body-copy">{t.removeEditionQuestion}</p>
          <div className="modal-actions">
            <button className="btn btn-ghost" type="button" onClick={() => setRemoving(null)}>
              {t.cancel}
            </button>
            <button
              className="btn btn-red"
              type="button"
              onClick={() => {
                setHistory(rows => rows.filter(row => row.id !== removing));
                setDirty(true);
                setRemoving(null);
              }}
            >
              {t.confirm}
            </button>
          </div>
        </Modal>
      )}
    </form>
  );
}

function TranslationFields({
  title,
  value,
  onChange,
}: {
  title: string;
  value: Text3;
  onChange: (value: Text3) => void;
}) {
  return (
    <div className="text3-editor">
      <h4>{title}</h4>
      {(['fr', 'ar', 'en'] as Lang[]).map(lang => (
        <label className="field" key={lang}>
          <span>{lang.toUpperCase()}</span>
          <textarea
            rows={3}
            maxLength={6000}
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
            value={value[lang]}
            onChange={event => onChange({ ...value, [lang]: event.target.value })}
          />
        </label>
      ))}
    </div>
  );
}
