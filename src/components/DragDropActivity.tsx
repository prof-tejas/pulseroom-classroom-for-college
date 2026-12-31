'use client';

import React, { useMemo, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  KeyboardSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, GripVertical, RotateCcw } from 'lucide-react';
import type { DragDropBlockData } from '@/types/database';

function SortableStepCard({
  id,
  index,
  text,
  disabled,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
}: {
  id: string;
  index: number;
  text: string;
  disabled: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3.5 py-3 shadow-xs transition ${
        isDragging ? 'z-20 ring-2 ring-[#F59E0B] opacity-90' : ''
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          disabled={disabled}
          aria-label="Drag to reorder"
          className="touch-none cursor-grab active:cursor-grabbing text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-4 w-4" />
        </button>
        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--surface-muted)] text-xs font-bold text-[var(--text-primary)]">
          {index + 1}
        </span>
        <span className="text-sm font-medium break-words">{text}</span>
      </div>

      {!disabled && (
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onMoveUp}
            disabled={!canMoveUp}
            aria-label="Move step up"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] disabled:opacity-30 cursor-pointer"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onMoveDown}
            disabled={!canMoveDown}
            aria-label="Move step down"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] disabled:opacity-30 cursor-pointer"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

function DraggableChoiceChip({
  id,
  label,
  disabled,
  isSelected,
  onClick,
}: {
  id: string;
  label: string;
  disabled: boolean;
  isSelected: boolean;
  onClick: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id,
      disabled,
    });

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;

  return (
    <button
      ref={setNodeRef}
      style={style}
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`touch-none inline-flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium transition cursor-grab active:cursor-grabbing ${
        isSelected
          ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[var(--text-primary)] ring-2 ring-[#F59E0B]/40'
          : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-primary)] hover:border-[#F59E0B]'
      } ${isDragging ? 'z-30 opacity-85 shadow-lg' : ''} disabled:cursor-default disabled:opacity-70`}
      {...listeners}
      {...attributes}
    >
      <GripVertical className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
      <span>{label}</span>
    </button>
  );
}

function DroppablePairSlot({
  pairId,
  assignedValue,
  disabled,
  hasActiveSelection,
  onAssignClick,
  onClear,
}: {
  pairId: string;
  assignedValue: string | undefined;
  disabled: boolean;
  hasActiveSelection: boolean;
  onAssignClick: () => void;
  onClear: () => void;
}) {
  const { isOver, setNodeRef } = useDroppable({
    id: `slot:${pairId}`,
    disabled,
  });

  return (
    <div
      ref={setNodeRef}
      onClick={() => {
        if (!disabled && hasActiveSelection) onAssignClick();
      }}
      className={`min-h-[46px] rounded-xl border-2 border-dashed px-3 py-2 flex items-center justify-between gap-2 transition ${
        isOver
          ? 'border-[#F59E0B] bg-[#F59E0B]/15'
          : assignedValue
            ? 'border-solid border-[#F59E0B]/60 bg-[#F59E0B]/10'
            : hasActiveSelection
              ? 'border-[#F59E0B]/70 bg-[var(--surface-muted)] cursor-pointer'
              : 'border-[var(--border-subtle)] bg-[var(--surface-muted)]'
      }`}
    >
      <span className="text-xs sm:text-sm font-medium text-[var(--text-primary)]">
        {assignedValue ||
          (hasActiveSelection
            ? 'Tap here to assign selected definition'
            : 'Drop matching definition here')}
      </span>
      {assignedValue && !disabled && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClear();
          }}
          aria-label="Clear match"
          className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
        >
          Clear
        </button>
      )}
    </div>
  );
}

interface DragDropActivityProps {
  data: DragDropBlockData;
  disabled: boolean;
  matches: Record<string, string>;
  onMatchesChange: (next: Record<string, string>) => void;
  order: string[];
  onOrderChange: (next: string[]) => void;
}

export function DragDropActivity({
  data,
  disabled,
  matches,
  onMatchesChange,
  order,
  onOrderChange,
}: DragDropActivityProps) {
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 140, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const pairs = useMemo(() => data.pairs ?? [], [data.pairs]);
  const rightPool = useMemo(() => {
    if (data.shuffledRights && data.shuffledRights.length > 0) {
      return data.shuffledRights;
    }
    return pairs.map((p) => p.right);
  }, [data.shuffledRights, pairs]);

  const usedValues = new Set(Object.values(matches));
  const availableChoices = rightPool.filter((r) => !usedValues.has(r));

  if (data.variant === 'order_steps') {
    const handleSortEnd = (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const oldIdx = order.indexOf(String(active.id));
      const newIdx = order.indexOf(String(over.id));
      if (oldIdx !== -1 && newIdx !== -1) {
        onOrderChange(arrayMove(order, oldIdx, newIdx));
      }
    };

    return (
      <div className="space-y-3">
        <p className="text-xs font-medium text-[var(--text-secondary)]">
          Drag cards (or use arrows) to put the steps in the correct sequence:
        </p>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleSortEnd}
        >
          <SortableContext
            items={order}
            strategy={verticalListSortingStrategy}
          >
            <div className="space-y-2">
              {order.map((step, idx) => (
                <SortableStepCard
                  key={step}
                  id={step}
                  index={idx}
                  text={step}
                  disabled={disabled}
                  canMoveUp={idx > 0}
                  canMoveDown={idx < order.length - 1}
                  onMoveUp={() =>
                    idx > 0 && onOrderChange(arrayMove(order, idx, idx - 1))
                  }
                  onMoveDown={() =>
                    idx < order.length - 1 &&
                    onOrderChange(arrayMove(order, idx, idx + 1))
                  }
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      </div>
    );
  }

  const handleMatchDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    const overId = String(over.id);
    if (!overId.startsWith('slot:')) return;
    const pairId = overId.replace('slot:', '');
    const choiceText = String(active.id).replace(/^choice:/, '');

    const next = { ...matches };
    // Remove choice from any previous slot
    for (const [k, v] of Object.entries(next)) {
      if (v === choiceText) delete next[k];
    }
    next[pairId] = choiceText;
    onMatchesChange(next);
    setSelectedChoice(null);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleMatchDragEnd}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            Drag each card on the right onto its matching term (or tap a card, then tap a slot):
          </p>
          {!disabled && Object.keys(matches).length > 0 && (
            <button
              type="button"
              onClick={() => {
                onMatchesChange({});
                setSelectedChoice(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
        </div>

        {/* Choice Pool */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-2">
            Available Matches ({availableChoices.length})
          </p>
          {availableChoices.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] italic">
              All items matched. Clear any slot below to reassign.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {availableChoices.map((choice) => (
                <DraggableChoiceChip
                  key={choice}
                  id={`choice:${choice}`}
                  label={choice}
                  disabled={disabled}
                  isSelected={selectedChoice === choice}
                  onClick={() =>
                    setSelectedChoice((prev) =>
                      prev === choice ? null : choice
                    )
                  }
                />
              ))}
            </div>
          )}
        </div>

        {/* Target Pairs */}
        <div className="space-y-2.5">
          {pairs.map((pair) => (
            <div
              key={pair.id}
              className="grid gap-2 sm:grid-cols-2 items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-3"
            >
              <div className="text-sm font-semibold text-[var(--text-primary)] px-1">
                {pair.left}
              </div>
              <DroppablePairSlot
                pairId={pair.id}
                assignedValue={matches[pair.id]}
                disabled={disabled}
                hasActiveSelection={Boolean(selectedChoice)}
                onAssignClick={() => {
                  if (!selectedChoice) return;
                  const next = { ...matches };
                  for (const [k, v] of Object.entries(next)) {
                    if (v === selectedChoice) delete next[k];
                  }
                  next[pair.id] = selectedChoice;
                  onMatchesChange(next);
                  setSelectedChoice(null);
                }}
                onClear={() => {
                  const next = { ...matches };
                  delete next[pair.id];
                  onMatchesChange(next);
                }}
              />
            </div>
          ))}
        </div>
      </div>
    </DndContext>
  );
}
