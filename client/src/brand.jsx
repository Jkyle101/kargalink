import logo from './assets/EHNCOR Final logo.png';

export const brandName = 'EHNCOR';
export const companyName = 'EHNCOR Freight Services, Inc.';

export function BrandLogo({className}) {
  return <img className={className} src={logo} alt={companyName} width={2172} height={724}/>;
}
