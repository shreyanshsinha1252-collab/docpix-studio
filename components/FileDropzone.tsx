"use client";

import { useId, useRef, useState } from "react";
import { UploadCloud } from "lucide-react";

interface FileDropzoneProps {
  accept: string;
  multiple?: boolean;
  onFilesSelected: (files: File[]) => void;
  title?: string;
  subtitle?: string;
  compact?: boolean;
  disabled?: boolean;
}

export function FileDropzone({
  accept,
  multiple = false,
  onFilesSelected,
  title = "Drop files here or click to browse",
  subtitle,
  compact = false,
  disabled = false,
}: FileDropzoneProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || disabled) return;
    const files = Array.from(fileList);
    onFilesSelected(multiple ? files : [files[0]]);
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  };

  return (
    <label
      htmlFor={inputId}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setIsDragging(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
      className={[
        "group relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed text-center transition",
        compact ? "px-4 py-6" : "px-6 py-12",
        isDragging
          ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40"
          : "border-slate-300 bg-studio-surface hover:border-indigo-400 hover:bg-studio-elevated/60 dark:border-slate-700 dark:hover:border-indigo-500",
        disabled ? "cursor-not-allowed opacity-60" : "",
      ].join(" ")}
    >
      <input
        id={inputId}
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(e) => handleFiles(e.target.files)}
        className="sr-only"
      />
      <div
        className={[
          "mb-3 flex items-center justify-center rounded-2xl border border-studio-border bg-studio-bg text-indigo-600 transition group-hover:scale-105 group-hover:bg-indigo-50 dark:text-indigo-400 dark:group-hover:bg-indigo-950/60",
          compact ? "h-10 w-10" : "h-14 w-14",
        ].join(" ")}
      >
        <UploadCloud className={compact ? "h-5 w-5" : "h-7 w-7"} />
      </div>
      <p className={compact ? "text-sm font-semibold text-studio-ink" : "text-base font-semibold text-studio-ink"}>
        {title}
      </p>
      {subtitle && <p className="mt-1 max-w-md text-xs text-studio-muted">{subtitle}</p>}
    </label>
  );
}
