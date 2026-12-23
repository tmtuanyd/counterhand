import "server-only";
import { sql } from "drizzle-orm";
import type { Channel, Role, Stage } from "@/domain/types";
import { db } from "./db/client";
import { readShop } from "./workspace";

export const STATS_DAYS = 14;

export interface StatsView {
  days: { day: string; whatsapp: number; instagram: number; messenger: number }[];
  chats: number;
  /** Seconds, median. Half of the customers waited less than this. */
  assistantAnswer: number | null;
  personAnswer: number | null;
  /** Chats that never needed a person. */
  withoutPerson: number;
  won: number;
  lost: number;
  revenue: number;
  stages: { stage: Stage; count: number; value: number }[];
  channels: { channel: Channel; chats: number; won: number; closed: number }[];
  followUps: { sent: number; answered: number };
  team: { id: string; name: string; role: Role; open: number; chats: number; answer: number | null; won: number; revenue: number }[];
}

/**
 * Numbers for the last two weeks, counted in the database. "Answer time" runs from the first
 * unanswered customer message to the next message from us, so three quick messages count as one question.
 */
export async function loadStats(workspaceId: string): Promise<StatsView> {
  const {
    now,
    profile: { timeZone: zone },
  } = await readShop(db(), workspaceId);
  const since = sql`(date_trunc('day', ${now.toISOString()}::timestamptz at time zone ${zone}::text) - make_interval(days => ${STATS_DAYS - 1})) at time zone ${zone}::text`;
  const chats = sql`select * from conversations where workspace_id = ${workspaceId} and not is_test and created_at >= ${since}`;
  const answers = sql`
    select question.conversation_id, answer.author, answer.person_id, extract(epoch from answer.created_at - question.created_at)::float as seconds
    from (
      select m.*, lag(m.author) over (partition by m.conversation_id order by m.seq) as before
      from messages m join conversations c on c.id = m.conversation_id where m.workspace_id = ${workspaceId} and not c.is_test
    ) question
    join lateral (
      select author, person_id, created_at from messages later
      where later.conversation_id = question.conversation_id and later.seq > question.seq and later.author <> 'customer'
      order by later.seq limit 1
    ) answer on true
    where question.author = 'customer' and question.before is distinct from 'customer' and question.created_at >= ${since}`;

  const [totals, days, stages, channels, followUps, team] = await Promise.all([
    rows<{ chats: number; without_person: number; won: number; lost: number; revenue: number; assistant: number | null; person: number | null }>(sql`
      with chats as (${chats}), answers as (${answers})
      select count(*)::int as chats,
        count(*) filter (where assignee_id is null and handler = 'ai' and not exists (select from messages m where m.conversation_id = chats.id and m.author = 'person'))::int as without_person,
        count(*) filter (where stage = 'won')::int as won,
        count(*) filter (where stage = 'lost')::int as lost,
        coalesce(sum(value) filter (where stage = 'won'), 0)::float as revenue,
        (select percentile_cont(0.5) within group (order by seconds) from answers where author = 'ai') as assistant,
        (select percentile_cont(0.5) within group (order by seconds) from answers where author = 'person') as person
      from chats`),
    rows<{ day: string; whatsapp: number; instagram: number; messenger: number }>(sql`
      with chats as (${chats})
      select to_char(day, 'YYYY-MM-DD') as day,
        count(chats.id) filter (where channel = 'whatsapp')::int as whatsapp,
        count(chats.id) filter (where channel = 'instagram')::int as instagram,
        count(chats.id) filter (where channel = 'messenger')::int as messenger
      from generate_series(${since} at time zone ${zone}::text, ${now.toISOString()}::timestamptz at time zone ${zone}::text, '1 day') day
      left join chats on date_trunc('day', chats.created_at at time zone ${zone}::text) = day
      group by day order by day`),
    rows<{ stage: Stage; count: number; value: number }>(sql`with chats as (${chats}) select stage, count(*)::int as count, coalesce(sum(value), 0)::float as value from chats group by stage`),
    rows<{ channel: Channel; chats: number; won: number; closed: number }>(sql`
      with chats as (${chats})
      select channel, count(*)::int as chats, count(*) filter (where stage = 'won')::int as won, count(*) filter (where stage in ('won', 'lost'))::int as closed
      from chats group by channel order by count(*) desc`),
    rows<{ sent: number; answered: number }>(sql`
      select count(*)::int as sent, count(*) filter (where exists (
        select from messages reply where reply.conversation_id = m.conversation_id and reply.seq > m.seq and reply.author = 'customer'))::int as answered
      from messages m where m.workspace_id = ${workspaceId} and m.is_follow_up and m.created_at >= ${since}`),
    rows<StatsView["team"][number]>(sql`
      with chats as (${chats}), answers as (${answers})
      select p.id, p.name, p.role,
        (select count(*)::int from conversations c where c.assignee_id = p.id and not c.is_test and c.handler = 'person' and c.stage not in ('won', 'lost')) as open,
        count(chats.id)::int as chats,
        (select percentile_cont(0.5) within group (order by seconds) from answers where answers.person_id = p.id) as answer,
        count(chats.id) filter (where chats.stage = 'won')::int as won,
        coalesce(sum(chats.value) filter (where chats.stage = 'won'), 0)::float as revenue
      from people p left join chats on chats.assignee_id = p.id
      where p.workspace_id = ${workspaceId} group by p.id order by revenue desc, p.name`),
  ]);
  const total = totals[0];
  if (!total) throw new Error("The numbers are missing");
  return {
    days,
    chats: total.chats,
    assistantAnswer: total.assistant,
    personAnswer: total.person,
    withoutPerson: total.without_person,
    won: total.won,
    lost: total.lost,
    revenue: total.revenue,
    stages,
    channels,
    followUps: followUps[0] ?? { sent: 0, answered: 0 },
    team,
  };
}

async function rows<Row extends Record<string, unknown>>(query: ReturnType<typeof sql>): Promise<Row[]> {
  return (await db().execute(query)).rows as Row[];
}
