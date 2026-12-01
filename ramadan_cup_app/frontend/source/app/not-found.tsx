import {siteUrl} from '@/urls';
import Link from '@/components/site-link';
export default function NotFound() {
  return <main className="not-found-page"><div><img src={siteUrl('/assets/ciel-white.png')} width={130} height={92} alt="Institut CIEL"/><span className="eyebrow">RAMADAN CUP · 404</span><h1>Page introuvable</h1><p>Cette page ou cette équipe n’existe pas.<br/>Retrouvez les informations du tournoi depuis l’accueil.</p><Link className="btn btn-red" href="/">Revenir à l’accueil</Link><Link className="arrow-link" href="/tournoi">Voir le tournoi →</Link></div></main>;
}
