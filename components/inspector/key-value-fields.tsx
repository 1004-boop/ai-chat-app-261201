"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Pair = {
  id: string;
  key: string;
  value: string;
};

type KeyValueFieldsProps = {
  legend: string;
  pairs: Pair[];
  keyPlaceholder: string;
  valuePlaceholder: string;
  onChange: (pairs: Pair[]) => void;
};

export function KeyValueFields({ legend, pairs, keyPlaceholder, valuePlaceholder, onChange }: KeyValueFieldsProps) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium">{legend}</legend>
      {pairs.map((pair) => (
        <div key={pair.id} className="flex items-center gap-2">
          <Label className="sr-only" htmlFor={`${pair.id}-key`}>
            {legend} 이름
          </Label>
          <Input
            id={`${pair.id}-key`}
            value={pair.key}
            placeholder={keyPlaceholder}
            onChange={(event) => update(pairs, pair.id, { key: event.target.value }, onChange)}
          />
          <Label className="sr-only" htmlFor={`${pair.id}-value`}>
            {legend} 값
          </Label>
          <Input
            id={`${pair.id}-value`}
            value={pair.value}
            placeholder={valuePlaceholder}
            onChange={(event) => update(pairs, pair.id, { value: event.target.value }, onChange)}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`${legend} 항목 삭제`}
            onClick={() => onChange(pairs.filter((item) => item.id !== pair.id))}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => onChange([...pairs, { id: crypto.randomUUID(), key: "", value: "" }])}
      >
        항목 추가
      </Button>
    </fieldset>
  );
}

function update(pairs: Pair[], id: string, patch: Partial<Pair>, onChange: (pairs: Pair[]) => void) {
  onChange(pairs.map((pair) => (pair.id === id ? { ...pair, ...patch } : pair)));
}
