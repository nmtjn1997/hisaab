// Made-up tickets and bills in the layouts airlines and hotels use. Tests print them to PDF or PNG.
const css = '<style>body{font:15px Arial;margin:40px;width:680px}table{width:100%;border-collapse:collapse;margin:18px 0}td,th{text-align:left;padding:8px 4px;border-bottom:1px solid #ccc}h1{font-size:26px}.r{text-align:right}</style>';
const rows = (...r) => r.map((c) => `<tr>${c.map((x, i) => `<td class="${i && i === c.length - 1 ? 'r' : ''}">${x}</td>`).join('')}</tr>`).join('');
export const flight = (d1, d2) => `${css}<h1>IndiGo</h1><p>PNR/Booking Ref.: <b>T7X9QZ</b></p><p>Status: CONFIRMED</p>
<table>${rows(['1. MR NAMIT JAIN', 'Adult'], ['2. MR DEEPAK KUMAR', 'Adult'])}</table>
<table><tr><th>Date</th><th>Flight</th><th>From</th><th>To</th><th>Departs</th><th>Arrives</th></tr>${rows([d1, '6E 2115', 'Delhi (DEL)', 'Goa (GOX)', '06:10', '08:45'], [d2, '6E 6218', 'Goa (GOX)', 'Delhi (DEL)', '21:35', '23:55'])}</table>
<table>${rows(['Base Fare', '18,400.00'], ['Taxes and Fees', '3,146.00'], ['Total Fare', 'INR 21,546.00'])}</table>`;
export const hotel = (d1, d2) => `${css}<h1>Sea Breeze Beach Resort</h1><p>Calangute, Goa 403516</p><p>Invoice No: SBR-20441</p><p>Guest Name: Namit Jain</p>
<p>Check-in: ${d1}</p><p>Check-out: ${d2}</p>
<table>${rows(['Room Rent', '96,000.00'], ['Restaurant', '4,250.00'], ['Sub Total', '1,00,250.00'], ['CGST', '9,022.50'], ['SGST', '9,022.50'], ['Grand Total', '1,18,295.00'])}</table>`;
export const dinner = `${css}<h1>Spice Garden</h1><p>Bill No 221</p><table>${rows(['Paneer Tikka', '320.00'], ['Dal Makhani', '280.00'], ['Garlic Naan', '200.00'], ['CGST', '20.00'], ['SGST', '20.00'], ['Grand Total', '840.00'])}</table>`;
// Two pages: the dinner bill, then its card slip.
export const twoPages = `${dinner}<div style="break-before:page"><h1>Card slip</h1><p>Approved 445566</p></div>`;
