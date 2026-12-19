/**
 * TEMPORARY catalog until P2's seed timetable lands in @ouroboros/data (PHASES task 1.8).
 * Train numbers 99xxx and all times are ILLUSTRATIVE, not real Indian Railways data.
 * Times are IST wall-clock; `day` = days after the train's first departure.
 */
export interface RawStop {
  code: string;
  arr: string | null;
  dep: string | null;
  day: number;
}
export interface RawTrain {
  trainNo: string;
  name: string;
  stops: RawStop[];
}

const s = (code: string, arr: string | null, dep: string | null, day = 0): RawStop => ({
  code,
  arr,
  dep,
  day,
});

export const STUB_TRAINS: RawTrain[] = [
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
];
