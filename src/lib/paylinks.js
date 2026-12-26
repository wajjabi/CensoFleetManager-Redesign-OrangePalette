// Official places to pay or check a ticket, charge or renewal. Every link was checked live on 26 December 2026.
// Private parking companies have no official payment site: their notice says how to pay them.
export const LINKS = {
  councilPcn: {url: 'https://www.gov.uk/pay-parking-fine', label: 'Pay your council on GOV.UK', note: 'Enter the postcode on the notice to reach the right council.'},
  tflPcn: {url: 'https://tfl.gov.uk/modes/driving/red-routes/penalty-charge-notices', label: 'Pay or challenge with TfL'},
  parkingAdvice: {url: 'https://www.gov.uk/parking-tickets', label: 'Your rights on GOV.UK', note: 'Pay a private parking company using the details on the notice.'},
  challenge: {url: 'https://www.gov.uk/parking-tickets/challenge-parking-council-ticket', label: 'How to challenge it'},
  speeding: {url: 'https://www.gov.uk/speeding-penalties', label: 'Speeding penalties on GOV.UK', note: 'Pay or respond using the details on your notice from the police.'},
  tflCharges: {url: 'https://tfl.gov.uk/modes/driving/pay-to-drive-in-london', label: 'Pay on TfL'},
  cleanAir: {url: 'https://www.gov.uk/clean-air-zones', label: 'Pay a Clean Air Zone charge'},
  dartford: {url: 'https://www.gov.uk/pay-dartford-crossing-charge', label: 'Pay the Dart Charge'},
  vehicleTax: {url: 'https://www.gov.uk/vehicle-tax', label: 'Tax your vehicle on GOV.UK'},
  motHistory: {url: 'https://www.gov.uk/check-mot-history', label: 'Check MOT history'},
};

const PRIVATE = /\b(ltd|limited|parkingeye|euro car parks|ncp|apcoa|ukpc|horizon|britannia|smart parking|parking (services|management))\b/i;
const TFL = /\b(tfl|transport for london)\b/i;
const LONDON = /\b(london|borough)\b/i;

// A web address printed on the notice, kept only if it's an official government or police site.
export const officialUrl = value => {
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return url.protocol === 'https:' && /(^|\.)(gov\.uk|police\.uk)$/.test(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
};

// item: a reminder ({category, scan: {issuer, url}}). Returns [{url, label, note?}], most useful first.
export function payLinksFor(item) {
  const issuer = item.scan?.issuer || item.issuer || '';
  const printed = item.scan?.url && officialUrl(item.scan.url);
  const links = [];
  if (printed) links.push({url: printed, label: 'Link on your notice'});
  switch (item.category) {
    case 'Parking notice':
    case 'Bus lane notice':
      if (TFL.test(issuer)) links.push(LINKS.tflPcn);
      else if (PRIVATE.test(issuer)) links.push(LINKS.parkingAdvice);
      else links.push(LINKS.councilPcn, LINKS.challenge);
      break;
    case 'Speeding notice': links.push(LINKS.speeding); break;
    case 'Congestion charge': links.push(LINKS.tflCharges); break;
    case 'Clean air zone': links.push(TFL.test(issuer) || LONDON.test(issuer) || !issuer ? LINKS.tflCharges : LINKS.cleanAir); if (!issuer) links.push(LINKS.cleanAir); break;
    case 'Toll': if (!issuer || /dart/i.test(issuer)) links.push(LINKS.dartford); break;
    case 'Road tax': links.push(LINKS.vehicleTax); break;
    case 'MOT': links.push(LINKS.motHistory); break;
    default: break;
  }
  return links.filter((link, i) => links.findIndex(other => other.url === link.url) === i);
}
