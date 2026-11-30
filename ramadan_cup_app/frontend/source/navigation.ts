import {appBase} from './urls';
export function usePathname(){const path=window.location.pathname,base=appBase();return base&&path.startsWith(base+'/')?path.slice(base.length):path;}
export function useSearchParams(){return new URLSearchParams(window.location.search);}
