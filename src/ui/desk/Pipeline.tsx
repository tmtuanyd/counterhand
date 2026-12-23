import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { useState } from "react";
import { canWorkOn } from "@/domain/permissions";
import { STAGES, type Stage } from "@/domain/types";
import type { ChatRow } from "@/server/views";
import { Avatar } from "../kit/Avatar";
import { CHANNELS } from "../kit/Channel";
import { NeedsPerson } from "../kit/Status";
import { STAGE_NAMES } from "../names";
import { useShop } from "../ShopContext";
import { useAction } from "../useDesk";
import { onPlainClick, toHref } from "../useRoute";
import type { DeskProps } from "./Desk";
import { StageDot } from "./StageDot";

const SHOWN = 12;

export function Pipeline({ me, desk, go }: DeskProps) {
  const action = useAction();
  // Shown at once, and dropped when the server has answered: then `desk` holds the truth.
  const [moving, setMoving] = useState<{ id: string; stage: Stage } | null>(null);
  const [heldId, setHeldId] = useState<string | null>(null);
  // Mouse and pen. With a keyboard or on a phone, the stage menu in the chat does the same.
  const { money } = useShop();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const leads = desk.chats.filter(({ isTest }) => !isTest).map((chat) => (chat.id === moving?.id ? { ...chat, stage: moving.stage } : chat));
  const held = leads.find(({ id }) => id === heldId);
  const open = leads.filter(({ stage }) => stage !== "won" && stage !== "lost");

  const drop = ({ active, over }: DragEndEvent) => {
    setHeldId(null);
    const stage = STAGES.find((name) => name === over?.id);
    const lead = leads.find(({ id }) => id === active.id);
    if (!stage || !lead || lead.stage === stage) return;
    setMoving({ id: lead.id, stage });
    action.mutate({ type: "set_stage", conversationId: lead.id, stage }, { onSettled: () => setMoving(null) });
  };
  const { now } = desk;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 pb-4 pt-6 lg:px-5">
        <h1 className="text-[26px]">Pipeline</h1>
        <p className="text-[15px] text-muted">
          {open.length} open leads worth {money(valueOf(open))}. <span className="hidden pointer-fine:inline">Drag a card to move it.</span>
        </p>
      </header>
      <DndContext id="pipeline" sensors={sensors} onDragStart={({ active }) => setHeldId(String(active.id))} onDragCancel={() => setHeldId(null)} onDragEnd={drop}>
        <div tabIndex={0} role="region" aria-label="Leads by stage" className="relative grid min-h-0 flex-1 snap-x scroll-px-4 auto-cols-[minmax(184px,1fr)] grid-flow-col gap-2.5 overflow-x-auto px-4 pb-4 -outline-offset-2 lg:scroll-px-5 lg:px-5">
          {STAGES.map((stage) => (
            <Column key={stage} stage={stage} leads={leads.filter((lead) => lead.stage === stage)} now={now} mayMove={(lead) => canWorkOn(me, lead)} go={go} />
          ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {held && (
            <div className="rotate-2 cursor-grabbing rounded-xl border border-line bg-raised p-3 text-ink shadow-lift">
              <CardText lead={held} now={now} />
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

const valueOf = (leads: ChatRow[]) => leads.reduce((sum, { value }) => sum + (value ?? 0), 0);

interface ColumnProps {
  stage: Stage;
  leads: ChatRow[];
  now: string;
  mayMove: (lead: ChatRow) => boolean;
  go: DeskProps["go"];
}

function Column({ stage, leads, now, mayMove, go }: ColumnProps) {
  const { money } = useShop();
  const [limit, setLimit] = useState(SHOWN);
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  return (
    <section ref={setNodeRef} aria-label={STAGE_NAMES[stage]} className={`flex min-h-0 snap-start flex-col rounded-2xl transition-colors ${isOver ? "bg-picked" : "bg-wash"}`}>
      <header className="px-3.5 pb-2.5 pt-3">
        <h2 className="flex items-center gap-2 text-sm">
          <StageDot stage={stage} /> {STAGE_NAMES[stage]} <span className="font-normal tabular-nums text-muted">{leads.length}</span>
        </h2>
        <p className="mt-0.5 tabular-nums text-muted">{money(valueOf(leads))}</p>
      </header>
      <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
        {leads.length === 0 && <li className="m-1 rounded-xl border border-dashed border-line px-3 py-5 text-center text-[13px] text-muted">{stage === "new" ? "New chats start here" : "No leads"}</li>}
        {leads.slice(0, limit).map((lead) => (
          <Card key={lead.id} lead={lead} now={now} mayMove={mayMove(lead)} go={go} />
        ))}
        {leads.length > limit && (
          <li>
            <button type="button" onClick={() => setLimit(limit + SHOWN)} className="min-h-9 w-full rounded-lg font-medium text-muted hover:bg-hover hover:text-ink">
              Show {Math.min(SHOWN, leads.length - limit)} more
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}

function Card({ lead, now, mayMove, go }: { lead: ChatRow; now: string; mayMove: boolean; go: DeskProps["go"] }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: lead.id, disabled: !mayMove });
  return (
    <li ref={setNodeRef} {...(mayMove ? listeners : {})} className={isDragging ? "opacity-35" : ""}>
      <a
        href={toHref({ chatId: lead.id })}
        draggable={false}
        onClick={onPlainClick(() => go({ chatId: lead.id }))}
        className="block select-none rounded-xl border border-line bg-raised p-3 shadow-card transition hover:border-muted/50 hover:shadow-lift"
      >
        <CardText lead={lead} now={now} />
      </a>
    </li>
  );
}

function CardText({ lead, now }: { lead: ChatRow; now: string }) {
  const { money, when } = useShop();
  return (
    <>
      <span className="flex items-center gap-2">
        <Avatar name={lead.customer} channel={lead.channel} size={26} />
        <span className="min-w-0 flex-1 truncate font-semibold">{lead.customer}</span>
        <span className="sr-only">{CHANNELS[lead.channel].name}</span>
      </span>
      <span className="mt-2.5 block text-muted">{lead.product ?? "No product yet"}</span>
      <span className="flex items-baseline justify-between gap-2">
        <span className="font-semibold tabular-nums">{lead.value === null ? "" : money(lead.value)}</span>
        <span className="text-xs text-muted">{when(lead.lastMessageAt, now)}</span>
      </span>
      {(lead.handler === "waiting" || lead.hasDraftOrder) && (
        <span className="mt-2 flex">
          <NeedsPerson>{lead.hasDraftOrder ? "Order to confirm" : "Needs a person"}</NeedsPerson>
        </span>
      )}
    </>
  );
}
