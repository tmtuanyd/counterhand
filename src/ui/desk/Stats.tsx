import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { formatDay, formatDuration } from "@/domain/time";
import { STAGES, type Channel } from "@/domain/types";
import type { StatsView } from "@/server/stats";
import { api } from "../api";
import { AssistantAvatar, Avatar } from "../kit/Avatar";
import { ChannelGlyph, CHANNELS } from "../kit/Channel";
import { Page, Panel } from "../kit/Page";
import { Skeleton } from "../kit/Status";
import { STAGE_NAMES } from "../names";
import { useShop } from "../ShopContext";
import { StageDot } from "./StageDot";

const CHANNEL_IDS = Object.keys(CHANNELS) as Channel[];
const percent = (part: number, whole: number) => (whole === 0 ? "None yet" : `${Math.round((part / whole) * 100)}%`);

export function Stats({ revision, isDemo }: { revision: number; isDemo: boolean }) {
  const { data, error } = useQuery({ queryKey: ["stats", revision], queryFn: api.stats, placeholderData: keepPreviousData });
  return (
    <Page title="Numbers" text={isDemo ? "The last 14 days. The history before today is made up, today is yours." : "The last 14 days."}>
      {error ? <p role="alert">{error.message}</p> : data ? <Content data={data} /> : <Skeleton label="Counting…" />}
    </Page>
  );
}

function Content({ data }: { data: StatsView }) {
  const { money } = useShop();
  const closed = data.won + data.lost;
  return (
    <>
      <div className="grid gap-4 @3xl:grid-cols-[1.35fr_1fr]">
        <Alone chats={data.chats} alone={data.withoutPerson} />
        <dl className="grid grid-cols-2 overflow-hidden rounded-2xl border border-line bg-raised *:border-line *:p-4 *:even:border-l *:nth-[n+3]:border-t @2xl:*:p-5">
          <Figure name="Assistant answers in" value={data.assistantAnswer === null ? "None yet" : formatDuration(data.assistantAnswer)} note="median" />
          <Figure name="People answer in" value={data.personAnswer === null ? "None yet" : formatDuration(data.personAnswer)} note="median" />
          <Figure name="Won" value={percent(data.won, closed)} note={`${data.won} of ${closed} closed leads`} />
          <Figure name="Sold" value={money(data.revenue)} note="value of the won leads" />
        </dl>
      </div>
      <ChatsPerDay days={data.days} />
      <div className="grid gap-4 @3xl:grid-cols-2">
        <Stages stages={data.stages} followUps={data.followUps} />
        <Channels channels={data.channels} />
      </div>
      <Team team={data.team} />
    </>
  );
}

/** The one number the shop pays for: chats that needed nobody. */
function Alone({ chats, alone }: { chats: number; alone: number }) {
  const share = chats === 0 ? 0 : (alone / chats) * 100;
  return (
    <section className="flex flex-col justify-between gap-6 rounded-2xl bg-tide-soft p-5 text-tide-ink @2xl:p-6">
      <h2 className="max-w-[22ch] text-[28px] leading-[1.15] @2xl:text-[32px]">
        {percent(alone, chats)} of {chats} chats needed nobody from the team
      </h2>
      <div>
        <div aria-hidden className="flex h-3 gap-0.5 overflow-hidden rounded-full">
          <span className="bg-tide" style={{ width: `${share}%` }} />
          <span className="flex-1 bg-ink" />
        </div>
        <p className="mt-2.5 flex flex-wrap justify-between gap-x-6 gap-y-1">
          <span className="inline-flex items-center gap-2">
            <span aria-hidden className="size-2.5 rounded-full bg-tide" /> {alone} by the assistant alone
          </span>
          <span className="inline-flex items-center gap-2">
            <span aria-hidden className="size-2.5 rounded-full bg-ink" /> {chats - alone} with a person
          </span>
        </p>
      </div>
    </section>
  );
}

function Figure({ name, value, note }: { name: string; value: string; note: string }) {
  return (
    <div>
      <dt className="text-muted">{name}</dt>
      <dd>
        <span className="mt-1 block text-2xl font-semibold tracking-tight">{value}</span>
        <span className="text-[13px] text-muted">{note}</span>
      </dd>
    </div>
  );
}

const PLOT = 168;

function ChatsPerDay({ days }: { days: StatsView["days"] }) {
  const [shown, setShown] = useState<string | null>(null);
  const totals = days.map((day) => day.whatsapp + day.instagram + day.messenger);
  const top = Math.max(4, ...totals);
  const legend = (
    <p className="flex flex-wrap gap-x-4 text-[13px] text-muted">
      {CHANNEL_IDS.map((channel) => (
        <span key={channel} className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: CHANNELS[channel].color }} />
          {CHANNELS[channel].name}
        </span>
      ))}
    </p>
  );
  return (
    <Panel title="New chats per day" aside={legend}>
      <ol className="flex" onMouseLeave={() => setShown(null)}>
        {days.map((day, index) => {
          const date = new Date(`${day.day}T12:00:00Z`);
          return (
            <li
              key={day.day}
              tabIndex={0}
              onMouseEnter={() => setShown(day.day)}
              onFocus={() => setShown(day.day)}
              onBlur={() => setShown(null)}
              className={`relative flex min-w-0 flex-1 flex-col items-center rounded-lg pb-1.5 pt-1 transition-colors ${shown === day.day ? "bg-hover" : ""}`}
            >
              <span className="sr-only">
                {formatDay(date, "UTC")}: {CHANNEL_IDS.map((channel) => `${day[channel]} ${CHANNELS[channel].name}`).join(", ")}
              </span>
              <span aria-hidden className="flex w-full flex-col items-center justify-end gap-0.5" style={{ height: PLOT }}>
                <span className="text-xs tabular-nums text-muted">{totals[index] || ""}</span>
                {[...CHANNEL_IDS]
                  .reverse()
                  .filter((channel) => day[channel] > 0)
                  .map((channel, position) => (
                    <span key={channel} className={`w-[62%] max-w-7 ${position === 0 ? "rounded-t-[4px]" : ""}`} style={{ height: (day[channel] / top) * (PLOT - 28), background: CHANNELS[channel].color }} />
                  ))}
              </span>
              <span aria-hidden className="w-full whitespace-nowrap border-t border-line pt-1.5 text-center text-xs text-muted">
                <span className={index % 2 === 0 ? "invisible @2xl:visible" : ""}>{date.getUTCDate()}</span>
              </span>
              {shown === day.day && <DayDetails day={day} title={formatDay(date, "UTC")} isLate={index > days.length / 2} />}
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

function DayDetails({ day, title, isLate }: { day: StatsView["days"][number]; title: string; isLate: boolean }) {
  return (
    <div aria-hidden className={`pointer-events-none absolute top-0 z-10 w-40 rounded-xl border border-line bg-raised px-3 py-2.5 text-[13px] shadow-lift ${isLate ? "right-full mr-1" : "left-full ml-1"}`}>
      <p className="font-semibold">{title}</p>
      {CHANNEL_IDS.map((channel) => (
        <p key={channel} className="mt-1 flex items-center gap-2 text-muted">
          <span className="size-2.5 rounded-[3px]" style={{ background: CHANNELS[channel].color }} />
          <span className="flex-1">{CHANNELS[channel].name}</span>
          <b className="font-semibold tabular-nums text-ink">{day[channel]}</b>
        </p>
      ))}
    </div>
  );
}

function Stages({ stages, followUps }: Pick<StatsView, "stages" | "followUps">) {
  const { money } = useShop();
  const rows = STAGES.map((stage) => stages.find((row) => row.stage === stage) ?? { stage, count: 0, value: 0 });
  const top = Math.max(1, ...rows.map(({ count }) => count));
  return (
    <Panel title="Where the leads are">
      <ul className="flex flex-col gap-3">
        {rows.map(({ stage, count, value }) => (
          <li key={stage} className="grid grid-cols-[100px_1fr_24px_minmax(76px,auto)] items-center gap-2">
            <span className="flex items-center gap-2">
              <StageDot stage={stage} /> {STAGE_NAMES[stage]}
            </span>
            <span aria-hidden className="h-2.5 overflow-hidden rounded-full bg-hover">
              <span className="block h-full rounded-full bg-ink" style={{ width: `${(count / top) * 100}%` }} />
            </span>
            <span className="text-right font-semibold tabular-nums">{count}</span>
            <span className="text-right tabular-nums text-muted">{money(value)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 border-t border-line pt-3 text-muted">
        {followUps.answered} of {followUps.sent} follow-ups got an answer.
      </p>
    </Panel>
  );
}

function Channels({ channels }: { channels: StatsView["channels"] }) {
  return (
    <Panel title="By channel">
      <Table name="Chats by channel" head={["Channel", "Chats", "Closed", "Won"]}>
        {channels.map(({ channel, chats, won, closed }) => (
          <Row key={channel} cells={[chats, closed, `${won} (${percent(won, closed)})`]}>
            <ChannelGlyph channel={channel} isDecoration /> {CHANNELS[channel].name}
          </Row>
        ))}
      </Table>
    </Panel>
  );
}

function Team({ team }: { team: StatsView["team"] }) {
  const { money } = useShop();
  return (
    <Panel title="The team">
      <Table name="The team's numbers" head={["Person", "Chats", "Open now", "Answers in", "Won", "Sold"]}>
        {team.map(({ id, name, open, chats, answer, won, revenue }) => (
          <Row key={id} cells={[chats, open, answer === null ? "None yet" : formatDuration(answer), won, money(revenue)]}>
            <Avatar name={name} size={26} /> {name}
          </Row>
        ))}
      </Table>
      <p className="mt-3 flex items-center gap-2 border-t border-line pt-3 text-muted">
        <AssistantAvatar size={20} /> Chats the assistant kept are not counted here.
      </p>
    </Panel>
  );
}

function Table({ name, head, children }: { name: string; head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={name}>
      <table className="w-full">
        <thead>
          <tr className="text-[13px] text-muted">
            {head.map((title, index) => (
              <th key={title} scope="col" className={`whitespace-nowrap pb-2 font-normal ${index === 0 ? "text-left" : "pl-4 text-right"}`}>
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Row({ cells, children }: { cells: (string | number)[]; children: ReactNode }) {
  return (
    <tr className="border-t border-line">
      <th scope="row" className="py-2.5 text-left font-medium">
        <span className="flex items-center gap-2.5 whitespace-nowrap">{children}</span>
      </th>
      {cells.map((cell, index) => (
        <td key={index} className="whitespace-nowrap pl-4 text-right tabular-nums">
          {cell}
        </td>
      ))}
    </tr>
  );
}
