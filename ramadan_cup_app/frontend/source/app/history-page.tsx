'use client';
import { siteUrl } from '@/urls';
import Link from '@/components/site-link';
import { ArrowUpRight, CalendarDays, HeartHandshake, Moon, Trophy, Users } from 'lucide-react';
import { SectionTitle, Tag, useCup } from '@/components/cup-ui';
import { historyAnchor, INSTITUT_CIEL_URL } from '@/lib/navigation';

export default function HistoryPage() {
  const { cup, lang, t } = useCup();
  const values = [
    { title: t.teamSpirit, text: t.teamSpiritText, Icon: Users },
    { title: t.respect, text: t.respectText, Icon: HeartHandshake },
    { title: t.passion, text: t.passionText, Icon: Trophy },
  ];
  return (
    <div className="container page-content history-page">
      <section className="history-opening">
        <div className="history-opening-copy">
          <span className="eyebrow">{t.aboutEyebrow}</span>
          <h2>{t.aboutTitle}</h2>
          <p className="history-lead">{cup.settings.intro[lang]}</p>
          <div className="history-since">
            <span>2022</span>
            <div>
              <strong>{t.firstEdition}</strong>
              <p>{t.historyBeginning}</p>
            </div>
          </div>
        </div>
        <div className="history-emblem" aria-hidden="true">
          <Moon size={36} strokeWidth={1} />
          <span>INSTITUT CIEL</span>
          <Trophy size={100} strokeWidth={0.8} />
          <strong>
            RAMADAN
            <br />
            CUP
          </strong>
          <small>EST. 2022</small>
        </div>
      </section>

      <div className="history-values">
        {values.map(({ title, text, Icon }) => (
          <article key={title}>
            <Icon size={25} strokeWidth={1.4} />
            <div>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          </article>
        ))}
      </div>

      <section className="history-editions">
        <SectionTitle eyebrow={t.since2022} title={t.history}>
          <span className="history-archive-label">
            <CalendarDays size={14} />
            {t.edition} <bdi dir="ltr">{cup.settings.edition}</bdi>
          </span>
        </SectionTitle>
        {cup.settings.history.length > 0 ? (
          <>
            <nav className="history-year-nav" aria-label={t.history}>
              {cup.settings.history.map(edition => (
                <a key={edition.id} href={`#${historyAnchor(edition.id)}`}>
                  <bdi dir="ltr">{edition.title}</bdi>
                </a>
              ))}
            </nav>
            <div className="history-timeline history-detailed">
              {cup.settings.history.map((edition, i) => {
                const imgSrc = edition.image
                  ? edition.image.startsWith('/')
                    ? siteUrl(edition.image)
                    : edition.image
                  : '';
                return (
                  <article id={historyAnchor(edition.id)} key={edition.id}>
                    <div className="history-year">
                      <span>{String(i + 1).padStart(2, '0')}</span>
                      <h3>
                        <bdi dir="ltr">{edition.title}</bdi>
                      </h3>
                    </div>
                    <div className="history-text">
                      <div className="history-text-head">
                        <span className="eyebrow">
                          {t.edition} <bdi dir="ltr">{edition.title}</bdi>
                        </span>
                        {edition.champion && (
                          <Tag tone="gold">
                            <Trophy size={11} /> {t.champion} : {edition.champion}
                          </Tag>
                        )}
                      </div>
                      <p>{edition.text[lang] || t.historyUnpublished}</p>
                      {imgSrc && (
                        <img
                          src={imgSrc}
                          alt={`${t.edition} ${edition.title}`}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        ) : (
          <p className="history-empty">{t.historyUnpublished}</p>
        )}
      </section>

      <section className="history-institut panel">
        <div className="history-institut-logos">
          <span>
            <img className="logo-light" src={siteUrl('/assets/ciel.png')} alt="Institut CIEL" width={140} height={100} />
            <img className="logo-dark" src={siteUrl('/assets/ciel-white.png')} alt="Institut CIEL" width={140} height={100} />
          </span>
          <img src={siteUrl('/assets/accredite.png')} alt="Établissement accrédité" width={80} height={80} />
        </div>
        <div>
          <span className="eyebrow">{t.organisation}</span>
          <h2>{t.organised}</h2>
          <p>{t.organisationText}</p>
          <a className="arrow-link" href={INSTITUT_CIEL_URL} target="_blank" rel="noopener noreferrer">
            {t.officialWebsite}
            <ArrowUpRight size={15} />
          </a>
        </div>
      </section>

      <section className="history-next">
        <div>
          <span className="eyebrow">
            {t.edition} <bdi dir="ltr">{cup.settings.edition}</bdi>
          </span>
          <h2>{t.nextChapter}</h2>
          <p>{t.nextChapterText}</p>
        </div>
        <Link className="btn btn-red" href="/tournoi">
          {t.discover}
          <ArrowUpRight size={16} />
        </Link>
      </section>
    </div>
  );
}
