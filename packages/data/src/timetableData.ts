/**
 * Seed timetable. Illustrative timetable for the hackathon demo: train numbers 99xxx and all
 * times are NOT real Indian Railways data. Verify against NTES/IRCTC before claiming real times.
 * Times are IST wall-clock "HH:MM"; `day` = days after the train's first departure.
 */
export const TIMETABLE_NOTE =
  'Illustrative timetable for the hackathon demo. Verify against NTES/IRCTC before claiming real times.';

type Stop = { code: string; arr: string | null; dep: string | null; day: number };
const s = (code: string, arr: string | null, dep: string | null, day = 0): Stop => ({
  code,
  arr,
  dep,
  day,
});

export const TIMETABLE_DATA: unknown = {
  note: TIMETABLE_NOTE,
  trains: [
    // Corridor A: Chandigarh → New Delhi → Prayagraj
    {
      trainNo: '99101',
      name: 'Chandigarh–New Delhi Fog Express (illustrative)',
      stops: [
        s('CDG', null, '10:00'),
        s('UMB', '10:45', '10:47'),
        s('KKDE', '11:20', '11:22'),
        s('PNP', '12:15', '12:17'),
        s('SNP', '13:00', '13:02'),
        s('NDLS', '13:40', null),
      ],
    },
    {
      trainNo: '99201',
      name: 'New Delhi–Prayagraj Express (illustrative)',
      stops: [
        s('NDLS', null, '15:10'),
        s('GZB', '15:45', '15:47'),
        s('ALJN', '17:30', '17:35'),
        s('CNB', '20:30', '20:35'),
        s('PRYJ', '22:45', null),
      ],
    },
    {
      trainNo: '99203',
      name: 'New Delhi–Prayagraj Mail (illustrative)',
      stops: [s('NDLS', null, '16:25'), s('CNB', '21:40', '21:45'), s('PRYJ', '23:55', null)],
    },
    {
      trainNo: '99205',
      name: 'New Delhi–Prayagraj Superfast (illustrative)',
      stops: [s('NDLS', null, '17:40'), s('CNB', '22:30', '22:35'), s('PRYJ', '00:40', null, 1)],
    },
    {
      trainNo: '99207',
      name: 'New Delhi–Prayagraj Night Express (illustrative)',
      stops: [s('NDLS', null, '20:15'), s('CNB', '01:50', '01:55', 1), s('PRYJ', '04:30', null, 1)],
    },
    // Corridor B: Amritsar → New Delhi → Lucknow
    {
      trainNo: '99102',
      name: 'Amritsar–New Delhi Intercity (illustrative)',
      stops: [
        s('ASR', null, '06:00'),
        s('JUC', '07:20', '07:25'),
        s('LDH', '08:15', '08:20'),
        s('UMB', '10:10', '10:12'),
        s('NDLS', '12:30', null),
      ],
    },
    {
      trainNo: '99211',
      name: 'New Delhi–Lucknow Express (illustrative)',
      stops: [
        s('NDLS', null, '14:00'),
        s('GZB', '14:35', '14:37'),
        s('MB', '16:40', '16:45'),
        s('BE', '18:05', '18:10'),
        s('LKO', '21:30', null),
      ],
    },
    {
      trainNo: '99213',
      name: 'New Delhi–Lucknow Mail (illustrative)',
      stops: [s('NDLS', null, '15:30'), s('MB', '18:20', '18:25'), s('LKO', '23:00', null)],
    },
    {
      trainNo: '99215',
      name: 'New Delhi–Lucknow Superfast (illustrative)',
      stops: [s('NDLS', null, '17:15'), s('BE', '21:40', '21:45'), s('LKO', '01:20', null, 1)],
    },
    {
      trainNo: '99217',
      name: 'New Delhi–Lucknow Night Express (illustrative)',
      stops: [s('NDLS', null, '21:50'), s('MB', '01:10', '01:15', 1), s('LKO', '06:30', null, 1)],
    },
  ],
};
