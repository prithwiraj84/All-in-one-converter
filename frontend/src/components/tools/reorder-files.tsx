"use client";

import type { ReactNode } from "react";
import { Reorder, useDragControls } from "framer-motion";
import { GripVertical } from "lucide-react";
import { fileKey, FILE_ROW } from "./file-dropzone";

interface Props {
  files: File[];
  onChange: (files: File[]) => void;
  /** The row's content, without the drag handle. */
  children: (file: File) => ReactNode;
}

function Row({ file, onMove, children }: { file: File; onMove: (by: number) => void; children: ReactNode }) {
  const controls = useDragControls();
  return (
    <Reorder.Item value={file} dragListener={false} dragControls={controls} className={FILE_ROW}>
      <button
        type="button"
        onPointerDown={(e) => controls.start(e)}
        onKeyDown={(e) => {
          const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
          if (!by) return;
          e.preventDefault();
          onMove(by);
        }}
        aria-label={`Move ${file.name}. Drag, or press the up and down arrow keys.`}
        className="-my-2 -ml-2 grid h-11 w-9 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-muted-foreground hover:text-foreground active:cursor-grabbing"
      >
        <GripVertical className="h-4 w-4" />
      </button>
      {children}
    </Reorder.Item>
  );
}

/** File list whose order can be changed. Loaded only once there are two files. */
export default function ReorderFiles({ files, onChange, children }: Props) {
  const move = (from: number, by: number) => {
    const to = from + by;
    if (to < 0 || to >= files.length) return;
    const next = [...files];
    [next[from], next[to]] = [next[to], next[from]];
    onChange(next);
  };
  return (
    <Reorder.Group axis="y" values={files} onReorder={onChange} className="space-y-2">
      {files.map((file, i) => (
        <Row key={fileKey(file)} file={file} onMove={(by) => move(i, by)}>
          {children(file)}
        </Row>
      ))}
    </Reorder.Group>
  );
}
