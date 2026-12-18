import {productEdition} from './product-edition';
// The app, website, favicon and native icon generator use the same vector source.
// Vite resolves this URL for both localhost and the packaged file:// application.
const resistorSymbol = new URL('../../../public/register-symbol.svg', import.meta.url).href;
export function RegisterMark({ size = 38 }: { size?: number }) {
  return <img className="register-mark" data-testid="register-logo" src={resistorSymbol} width={size} height={size} alt="" aria-hidden="true" draggable={false}/>;
}
export default function Brand({ viewer = false }: { viewer?: boolean }) {
  return <div className="register-brand" aria-label={productEdition.name} data-product-edition={productEdition.edition}><div className="register-brand-symbol"><RegisterMark/></div><div className="register-brand-wordmark"><strong>Resistor <span className="edition-wordmark">{productEdition.edition==='edu'?'Edu':'Industry'}</span></strong><small>{viewer ? 'LAYOUT VIEWER' : productEdition.edition==='edu'?'LEARNING WORKBENCH':'ENGINEERING WORKBENCH'}</small></div></div>;
}
