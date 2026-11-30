import type {AnchorHTMLAttributes} from 'react';
import {siteUrl} from '../urls';
type Props=AnchorHTMLAttributes<HTMLAnchorElement>&{href:string;scroll?:boolean};
export default function SiteLink({scroll:_scroll,href,...props}:Props){return <a {...props} href={siteUrl(href)}/>;}
