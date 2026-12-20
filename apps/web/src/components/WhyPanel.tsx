import type { AssessmentDto, LegView, TripViewResponse } from '@ouroboros/contracts';
import { copy } from '../copy/en';
import { formatChance, formatDelay, formatIst } from '../lib/format';
import { stationName } from '../lib/stations';

interface Props {
  assessment: AssessmentDto;
  legs: readonly [LegView, LegView];
  profile: TripViewResponse['profile'];
  interchange: string;
}

/** DESIGN §3.4: each input on one line. */
export function WhyPanel({ assessment: a, legs, profile, interchange }: Props) {
  const { why } = copy;
  const [leg1, leg2] = legs;
  const d1 = leg1.lastDelayMin;
  const ago = a.staleness.leg1Min;
  const d2 = leg2.lastDelayMin;

  const rows: [string, string, string][] = [
    [
      why.eta1,
      formatIst(a.eta1),
      d1 === null && ago === null
        ? ''
        : why.eta1Detail(
            d1 === null ? '' : `${formatDelay(d1)}${d1 === 0 ? '' : ' min'}`,
            ago === null ? '' : why.reported(Math.round(ago)),
          ),
    ],
    [why.fog, why.fogLevels[a.fogLevel], ''],
    [
      why.walk(stationName(interchange)),
      copy.common.min(Math.round(a.walkMin)),
      why.walkDetail(
        why.profileWords[profile],
        leg2.platform ? copy.trip.platform(leg2.platform) : copy.trip.platformUnknown,
      ),
    ],
    [
      why.second,
      formatIst(a.etd2),
      d2 === null || d2 === 0 ? why.secondNoReport : why.secondDelay(formatDelay(d2)),
    ],
    [why.spare, why.spareValue(Math.round(a.slackMin), Math.round(a.sigmaMin)), ''],
  ];

  return (
    <div className="rounded-(--radius-card) bg-fog-100 p-3 sm:p-4">
      <h3 className="mb-3 text-sm font-semibold tracking-wide text-fog-600 uppercase">
        {copy.trip.whyTitle}
      </h3>
      <dl className="flex flex-col gap-2">
        {rows.map(([label, value, detail]) => (
          <div
            key={label}
            className="grid grid-cols-[minmax(0,7rem)_1fr] gap-x-3 sm:grid-cols-[minmax(0,9rem)_1fr]"
          >
            <dt className="text-fog-600">{label}</dt>
            <dd>
              <span className="font-semibold">{value}</span>
              {detail && <span className="block text-sm text-fog-600">{detail}</span>}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 border-t border-fog-300 pt-3 text-lg font-semibold">
        {why.result(formatChance(a.pConnect))}
      </p>
      {a.reasons.length > 1 && (
        <ul className="mt-2 list-disc pl-5 text-sm text-fog-600">
          {a.reasons.slice(1).map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
