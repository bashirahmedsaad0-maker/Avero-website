/* Avero prices and availability.
   Copied from Zain Properties' own pricing and availability page
   (https://zainpropertieske.com/availability/, which embeds https://modera.africa/p/798e9be9c766a4ef1c)
   on 13 December 2026. The site reads every price, count and status from this one file.

   To update when homes sell or prices change:
   - kes: the KES price of each home on that floor, in plan order (home 01 first). null when it is not for sale.
   - status: every home that is NOT available, by number, as "Booked" or "Sold". A home missing from it is available.
   - asOf: the date you copied the figures.
   USD prices are not stored: they are KES divided by kesPerUsd, rounded to the dollar, as on Zain's page.

   Layout rows: [type, facing, corner (1 or 0), size in m², size in sq ft]. Facing uses the site's names:
   City (front, 20 m road), Lavington (west, 6 m road), Karura (east, toward the highway, 9 m road), Green (rear). */
window.AVERO_AVAILABILITY = {
  asOf: '2026-12-13',
  source: 'https://zainpropertieske.com/availability/',
  kesPerUsd: 130,
  layouts: {
    apt: [
      ['2 Bed', 'Lavington and Green', 1, 116, 1249],
      ['1 Bed', 'Lavington', 0, 60, 646],
      ['2 Bed', 'Lavington and City', 1, 125, 1346],
      ['1 Bed', 'City', 0, 64, 689],
      ['1 Bed', 'City', 0, 56, 603],
      ['1 Bed', 'City', 0, 64, 689],
      ['2 Bed', 'City and Karura', 1, 95, 1023],
      ['1 Bed', 'Karura', 0, 60, 646],
      ['2 Bed', 'Karura and Green', 1, 95, 1023],
      ['1 Bed', 'Green', 0, 56, 603],
      ['Studio', 'Green', 0, 36, 388],
      ['Studio', 'Green', 0, 36, 388],
      ['Studio', 'Green', 0, 36, 388],
      ['Studio', 'Green', 0, 36, 388],
      ['Mini 1 Bed', 'Green', 0, 40, 431],
      ['Mini 1 Bed', 'Green', 0, 40, 431]
    ],
    dpx: [
      ['1 Bed Duplex', 'Lavington and Green', 1, 67, 721],
      ['Loft', 'Lavington', 0, 58, 624],
      ['Loft', 'Lavington', 0, 58, 624],
      ['2 Bed Duplex', 'Lavington', 0, 135, 1453],
      ['Loft', 'Lavington', 0, 58, 624],
      ['Loft', 'Lavington', 0, 58, 624],
      ['1 Bed Duplex', 'Lavington and City', 1, 76, 818],
      ['1 Bed Duplex', 'City', 0, 88, 947],
      ['1 Bed Duplex', 'City', 0, 88, 947],
      ['3 Bed Duplex', 'City', 0, 165, 1776],
      ['3 Bed Duplex', 'City and Karura', 1, 165, 1776],
      ['2 Bed Duplex', 'Karura', 0, 135, 1453],
      ['1 Bed Duplex', 'Karura and Green', 1, 81, 872],
      ['1 Bed Duplex', 'Green', 0, 90, 969],
      ['1 Bed Duplex', 'Green', 0, 64, 689],
      ['1 Bed Duplex', 'Green', 0, 64, 689],
      ['1 Bed Duplex', 'Green', 0, 64, 689],
      ['1 Bed Duplex', 'Green', 0, 64, 689],
      ['1 Bed Duplex', 'Green', 0, 60, 646],
      ['1 Bed Duplex', 'Green', 0, 60, 646]
    ]
  },
  /* duplexes span two floors and are numbered by their lower floor */
  floors: [
    { label: 'Floor 1', first: 1, layout: 'apt', kes: [14500000, null, 15625000, 8000000, 7000000, null, 11875000, 7500000, 11875000, 7000000, 4140000, null, 4140000, 4140000, 5000000, null] },
    { label: 'Floor 2', first: 2, layout: 'apt', kes: [14645000, 7575000, 15781000, null, 7070000, 8080000, 11994000, null, 11994000, 7070000, 4181000, 4181000, 4181000, 4181000, 5050000, 5050000] },
    { label: 'Floor 3', first: 3, layout: 'apt', kes: [14791000, 7651000, null, 8161000, 7141000, 8161000, 12114000, 7651000, 12114000, 7141000, 4223000, 4223000, 4223000, null, 5101000, 5101000] },
    { label: 'Floor 4', first: 4, layout: 'apt', kes: [14939000, 7727000, 16098000, 8242000, null, 8242000, 12235000, 7727000, 12235000, 7212000, 4265000, null, 4265000, 4265000, 5152000, 5152000] },
    { label: 'Floor 5', first: 5, layout: 'apt', kes: [15089000, 7805000, 16259000, 8325000, 7284000, 8325000, 12357000, 7805000, 12357000, 7284000, 4308000, null, null, 4308000, 5203000, null] },
    { label: 'Floor 6', first: 6, layout: 'apt', kes: [15240000, 7883000, 16422000, 8408000, 7357000, 8408000, 12481000, 7883000, null, 7357000, 4351000, null, 4351000, 4351000, 5255000, null] },
    { label: 'Floor 7', first: 7, layout: 'apt', kes: [15392000, 7961000, 16586000, 8492000, 7431000, 8492000, 12606000, 7961000, 12606000, 7431000, 4395000, null, 4395000, 4395000, 5308000, null] },
    { label: 'Floor 8', first: 8, layout: 'apt', kes: [15546000, null, 16752000, 8577000, 7505000, 8577000, 12732000, 8041000, null, 7505000, 4439000, null, null, null, null, null] },
    { label: 'Floor 9', first: 9, layout: 'apt', kes: [15701000, 8121000, 16920000, 8663000, 7580000, 8663000, 12859000, 8121000, 12859000, 7580000, 4483000, null, null, 4483000, 5414000, null] },
    { label: 'Floor 10', first: 10, layout: 'apt', kes: [15858000, 8203000, 17089000, 8749000, 7656000, 8749000, 12988000, 8203000, 12988000, 7656000, 4528000, null, 4528000, 4528000, 5468000, null] },
    { label: 'Floor 11', first: 11, layout: 'apt', kes: [16017000, 8285000, 17260000, 8837000, 7732000, 8837000, 13117000, 8285000, 13117000, 7732000, 4573000, 4573000, 4573000, 4573000, 5523000, null] },
    { label: 'Floor 12', first: 12, layout: 'apt', kes: [16177000, 8368000, 17432000, 8925000, 7810000, 8925000, 13249000, 8368000, 13249000, null, 4619000, 4619000, 4619000, 4619000, 5578000, null] },
    { label: 'Floors 13–14', first: 13, layout: 'dpx', kes: [10385000, null, 8990000, 20250000, 8990000, 8990000, 11780000, 13640000, null, 24750000, 24750000, 20250000, 12555000, 13950000, 9920000, 9920000, 9920000, 9920000, null, 9300000] },
    { label: 'Floors 15–16', first: 15, layout: 'dpx', kes: [10593000, 9170000, 9170000, null, 9170000, 9170000, 12016000, 13913000, 13913000, 25245000, 25245000, 20655000, 12806000, 14229000, 10118000, 10118000, 10118000, 10118000, 9486000, 9486000] },
    { label: 'Floors 17–18', first: 17, layout: 'dpx', kes: [10805000, 9353000, 9353000, 21068000, 9353000, 9353000, 12256000, null, 14191000, null, null, 21068000, 13062000, 14514000, 10321000, 10321000, 10321000, 10321000, 9676000, 9676000] },
    { label: 'Floors 19–20', first: 19, layout: 'dpx', kes: [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null] }
  ],
  status: {
    '102': 'Booked', '106': 'Booked', '112': 'Sold', '116': 'Sold',
    '204': 'Booked', '208': 'Booked',
    '303': 'Booked', '314': 'Booked',
    '405': 'Booked', '412': 'Booked',
    '512': 'Booked', '513': 'Sold', '516': 'Booked',
    '609': 'Booked', '612': 'Booked', '616': 'Booked',
    '712': 'Booked', '716': 'Sold',
    '802': 'Booked', '809': 'Booked', '812': 'Booked', '813': 'Booked', '814': 'Sold', '815': 'Booked', '816': 'Sold',
    '912': 'Booked', '913': 'Booked', '916': 'Sold',
    '1012': 'Sold', '1016': 'Sold',
    '1116': 'Sold',
    '1210': 'Booked', '1216': 'Sold',
    '1302': 'Booked', '1309': 'Booked', '1319': 'Booked',
    '1504': 'Booked',
    '1708': 'Booked', '1710': 'Booked', '1711': 'Booked',
    '1901': 'Booked', '1902': 'Booked', '1903': 'Booked', '1904': 'Booked', '1905': 'Booked',
    '1906': 'Booked', '1907': 'Booked', '1908': 'Booked', '1909': 'Booked', '1910': 'Booked',
    '1911': 'Booked', '1912': 'Booked', '1913': 'Booked', '1914': 'Booked', '1915': 'Booked',
    '1916': 'Booked', '1917': 'Booked', '1918': 'Booked', '1919': 'Booked', '1920': 'Booked'
  }
};
