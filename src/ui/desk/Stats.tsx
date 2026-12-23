import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { formatMoney } from "@/domain/money";
import { formatDay, formatDuration } from "@/domain/time";
import { STAGES, type Channel } from "@/domain/types";
import type { StatsView } from "@/server/stats";
import { api } from "../api";
import { CHANNELS } from "../parts";
import { STAGE_NAMES } from "./stages";

const CHANNEL_IDS = Object.keys(CHANNELS) as Channel[];
const percent = (part: number, whole: number) => (whole === 0 ? "none yet" : `${Math.round((part / whole) * 100)}%`);

export function Stats({ revision }: { revision: number }) {
  const { data, error } = useQuery({ queryKey: ["stats", revision], queryFn: api.stats, placeholderData: keepPreviousData });
  if (error) return <p className="p-6 text-muted">{error.message}</p>;
  if (!data) return <p className="p-6 text-muted">Counting</p>;
  const closed = data.won + data.lost;
  return (
    <div tabIndex={0} role="region" aria-label="Numbers" className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-4 py-5 lg:px-6">
      <div>
        <h2 className="max-w-[24ch] text-3xl">
          {percent(data.withoutPerson, data.chats)} of {data.chats} chats needed nobody from the team
        </h2>
        <p className="mt-1.5 text-muted">Last 14 days. The history before today is made up, today is yours.</p>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-4">
        <Figure name="Assistant answers in" value={data.assistantAnswer === null ? "none yet" : formatDuration(data.assistantAnswer)} note="median" />
        <Figure name="People answer in" value={data.personAnswer === null ? "none yet" : formatDuration(data.personAnswer)} note="median" />
        <Figure name="Won" value={percent(data.won, closed)} note={`${data.won} of ${closed} closed leads`} />
        <Figure name="Sold" value={formatMoney(data.revenue)} note="value of the won leads" />
      </dl>
      <ChatsPerDay days={data.days} />
      <div className="grid gap-8 md:grid-cols-2">
        <Stages stages={data.stages} followUps={data.followUps} />
        <Channels channels={data.channels} />
      </div>
      <Team team={data.team} />
    </div>
  );
}

function Figure({ name, value, note }: { name: string; value: string; note: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{name}</dt>
      <dd>
        <span className="block font-display text-2xl font-semibold">{value}</span>
        <span className="text-sm text-muted">{note}</span>
      </dd>
    </div>
  );
}

function ChatsPerDay({ days }: { days: StatsView["days"] }) {
  const [shown, setShown] = useState<string | null>(null);
  const totals = days.map((day) => day.whatsapp + day.instagram + day.messenger);
  const top = Math.max(4, ...totals);
  const picked = days.find(({ day }) => day === shown);
  return (
    <figure>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="text-lg">New chats per day</h3>
        <p className="flex gap-4 text-sm text-muted">
          {CHANNEL_IDS.map((channel) => (
            <span key={channel} className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-sm" style={{ background: CHANNELS[channel].color }} />
              {CHANNELS[channel].name}
              {picked && <b className="font-semibold tabular-nums text-ink">{picked[channel]}</b>}
            </span>
          ))}
        </p>
      </figcaption>
      <ol className="mt-3 flex h-44 items-stretch gap-1 border-b border-line" onMouseLeave={() => setShown(null)}>
        {days.map((day, index) => {
          const total = totals[index] ?? 0;
          const label = formatDay(new Date(`${day.day}T12:00:00+08:00`));
          return (
            <li
              key={day.day}
              tabIndex={0}
              onMouseEnter={() => setShown(day.day)}
              onFocus={() => setShown(day.day)}
              onBlur={() => setShown(null)}
              className={`flex flex-1 flex-col items-center justify-end gap-0.5 rounded-t-md ${shown === day.day ? "bg-soft" : ""}`}
            >
              <span className="sr-only">
                {label}: {CHANNEL_IDS.map((channel) => `${day[channel]} ${CHANNELS[channel].name}`).join(", ")}
              </span>
              <span aria-hidden className="text-xs tabular-nums text-muted">
                {total || ""}
              </span>
              {[...CHANNEL_IDS]
                .reverse()
                .filter((channel) => day[channel] > 0)
                .map((channel, position) => (
                  <span key={channel} aria-hidden className={`w-full max-w-6 ${position === 0 ? "rounded-t" : ""}`} style={{ height: `${(day[channel] / top) * 82}%`, background: CHANNELS[channel].color }} />
                ))}
            </li>
          );
        })}
      </ol>
      <ol aria-hidden className="mt-1 flex gap-1 text-center text-xs text-muted">
        {days.map(({ day }, index) => (
          <li key={day} className="flex-1 whitespace-nowrap">
            {index % 3 === 1 ? formatDay(new Date(`${day}T12:00:00+08:00`)).replace(/^\w+ /, "") : ""}
          </li>
        ))}
      </ol>
    </figure>
  );
}

function Stages({ stages, followUps }: Pick<StatsView, "stages" | "followUps">) {
  const rows = STAGES.map((stage) => stages.find((row) => row.stage === stage) ?? { stage, count: 0, value: 0 });
  const top = Math.max(1, ...rows.map(({ count }) => count));
  return (
    <section>
      <h3 className="text-lg">Where the leads are</h3>
      <ul className="mt-3 flex flex-col gap-2 text-sm">
        {rows.map(({ stage, count, value }) => (
          <li key={stage} className="grid grid-cols-[76px_1fr_auto] items-center gap-3">
            {STAGE_NAMES[stage]}
            <span aria-hidden className="block h-4">
              <span className="block h-full rounded-r bg-ink" style={{ width: `${(count / top) * 100}%` }} />
            </span>
            <span className="tabular-nums">
              {count} <span className="text-muted">worth {formatMoney(value)}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted">
        {followUps.answered} of {followUps.sent} follow-ups got an answer.
      </p>
    </section>
  );
}

function Channels({ channels }: { channels: StatsView["channels"] }) {
  return (
    <section>
      <h3 className="text-lg">By channel</h3>
      <Table head={["Channel", "Chats", "Won"]}>
        {channels.map(({ channel, chats, won, closed }) => (
          <tr key={channel} className="border-t border-line">
            <th scope="row" className="py-2 text-left font-normal">
              {CHANNELS[channel].name}
            </th>
            <td className="text-right tabular-nums">{chats}</td>
            <td className="text-right tabular-nums">
              {won} <span className="text-muted">of {closed} closed</span>
            </td>
          </tr>
        ))}
      </Table>
    </section>
  );
}

function Team({ team }: { team: StatsView["team"] }) {
  return (
    <section>
      <h3 className="text-lg">The team</h3>
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="The team's numbers">
        <Table head={["Person", "Chats", "Open now", "Answers in", "Won", "Sold"]}>
          {team.map(({ id, name, open, chats, answer, won, revenue }) => (
            <tr key={id} className="border-t border-line">
              <th scope="row" className="whitespace-nowrap py-2 text-left font-normal">
                {name}
              </th>
              <td className="text-right tabular-nums">{chats}</td>
              <td className="text-right tabular-nums">{open}</td>
              <td className="whitespace-nowrap pl-3 text-right tabular-nums">{answer === null ? "none yet" : formatDuration(answer)}</td>
              <td className="text-right tabular-nums">{won}</td>
              <td className="pl-3 text-right tabular-nums">{formatMoney(revenue)}</td>
            </tr>
          ))}
        </Table>
      </div>
    </section>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <table className="mt-2 w-full text-sm">
      <thead>
        <tr className="text-muted">
          {head.map((name, index) => (
            <th key={name} scope="col" className={`whitespace-nowrap py-1.5 font-normal ${index === 0 ? "text-left" : "pl-3 text-right"}`}>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}
