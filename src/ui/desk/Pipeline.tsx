import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { useState } from "react";
import { formatMoney } from "@/domain/money";
import { canWorkOn } from "@/domain/permissions";
import { STAGES, type Stage } from "@/domain/types";
import type { ChatRow } from "@/server/views";
import { ChannelIcon, NeedsPerson } from "../parts";
import { useAction } from "../useDesk";
import type { DeskProps } from "./Desk";
import { STAGE_NAMES } from "./stages";

const SHOWN = 12;

export function Pipeline({ me, desk, onOpenChat }: DeskProps) {
  const action = useAction();
  // Shown at once, and dropped when the server has answered: then `desk` holds the truth.
  const [moving, setMoving] = useState<{ id: string; stage: Stage } | null>(null);
  const [heldId, setHeldId] = useState<string | null>(null);
  // Mouse and pen. With a keyboard or on a phone, the stage menu in the chat does the same.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const leads = desk.chats.map((chat) => (chat.id === moving?.id ? { ...chat, stage: moving.stage } : chat));

  const held = leads.find(({ id }) => id === heldId);

  const drop = ({ active, over }: DragEndEvent) => {
    setHeldId(null);
    const stage = STAGES.find((name) => name === over?.id);
    const lead = leads.find(({ id }) => id === active.id);
    if (!stage || !lead || lead.stage === stage) return;
    setMoving({ id: lead.id, stage });
    action.mutate({ type: "set_stage", conversationId: lead.id, stage }, { onSettled: () => setMoving(null) });
  };

  return (
    <DndContext id="pipeline" sensors={sensors} onDragStart={({ active }) => setHeldId(String(active.id))} onDragCancel={() => setHeldId(null)} onDragEnd={drop}>
      <div className="grid min-h-0 flex-1 auto-cols-[minmax(176px,1fr)] grid-flow-col gap-2 overflow-x-auto p-3 lg:auto-cols-[minmax(150px,1fr)] lg:p-4">
        {STAGES.map((stage) => (
          <Column key={stage} stage={stage} leads={leads.filter((lead) => lead.stage === stage)} mayMove={(lead) => canWorkOn(me, lead)} onOpenChat={onOpenChat} />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>{held && <div className="rotate-2 cursor-grabbing rounded-lg bg-paper px-2.5 py-2 text-sm shadow-xl"><CardText lead={held} /></div>}</DragOverlay>
    </DndContext>
  );
}

function Column({ stage, leads, mayMove, onOpenChat }: { stage: Stage; leads: ChatRow[]; mayMove: (lead: ChatRow) => boolean; onOpenChat: DeskProps["onOpenChat"] }) {
  const [limit, setLimit] = useState(SHOWN);
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  const value = leads.reduce((sum, lead) => sum + (lead.value ?? 0), 0);
  return (
    <section ref={setNodeRef} aria-label={STAGE_NAMES[stage]} className={`flex min-h-0 flex-col rounded-xl p-1.5 ${isOver ? "bg-tint" : "bg-soft"}`}>
      <header className="px-2 pb-2 pt-1.5">
        <h2 className="flex items-baseline justify-between text-base">
          {STAGE_NAMES[stage]} <span className="font-sans text-sm font-normal text-muted">{leads.length}</span>
        </h2>
        <p className="text-sm tabular-nums text-muted">{formatMoney(value)}</p>
      </header>
      <ul className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">
        {leads.slice(0, limit).map((lead) => (
          <Card key={lead.id} lead={lead} mayMove={mayMove(lead)} onOpen={() => onOpenChat(lead.id)} />
        ))}
        {leads.length > limit && (
          <li>
            <button type="button" onClick={() => setLimit(limit + SHOWN)} className="min-h-9 w-full rounded-lg text-sm text-muted underline-offset-2 hover:underline">
              Show more
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}

function Card({ lead, mayMove, onOpen }: { lead: ChatRow; mayMove: boolean; onOpen: () => void }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: lead.id, disabled: !mayMove });
  return (
    <li ref={setNodeRef} {...(mayMove ? listeners : {})} className={isDragging ? "opacity-40" : ""}>
      <button type="button" onClick={onOpen} className={`block w-full rounded-lg bg-paper px-2.5 py-2 text-left text-sm hover:shadow-sm ${mayMove ? "cursor-grab" : ""}`}>
        <CardText lead={lead} />
      </button>
    </li>
  );
}

function CardText({ lead }: { lead: ChatRow }) {
  return (
    <>
      <span className="flex items-center gap-1.5">
        <ChannelIcon channel={lead.channel} size={14} />
        <span className="min-w-0 flex-1 truncate font-medium">{lead.customer}</span>
      </span>
      <span className="flex justify-between gap-1 text-muted">
        <span className="truncate">{lead.product ?? "No bike yet"}</span>
        {lead.value !== null && <span className="tabular-nums">{formatMoney(lead.value).slice(1)}</span>}
      </span>
      {(lead.handler === "waiting" || lead.hasDraftOrder) && <NeedsPerson>{lead.hasDraftOrder ? "Order to confirm" : "Needs a person"}</NeedsPerson>}
    </>
  );
}
