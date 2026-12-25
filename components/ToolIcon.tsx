import {
  Combine,
  EyeOff,
  FileCheck2,
  FileCode2,
  FileImage,
  FileOutput,
  FilePenLine,
  FileSpreadsheet,
  FileText,
  FileUp,
  IdCard,
  LayoutGrid,
  Minimize2,
  PenTool,
  Presentation,
  RefreshCw,
  RotateCw,
  Scaling,
  ScanLine,
  Scissors,
  Stamp,
} from "lucide-react";
import type { ToolIconKey } from "@/lib/tools-catalog";

interface ToolIconProps {
  name: ToolIconKey;
  className?: string;
}

export function ToolIcon({ name, className = "h-5 w-5" }: ToolIconProps) {
  switch (name) {
    case "resize":
      return <Scaling className={className} />;
    case "passport":
      return <IdCard className={className} />;
    case "convert":
      return <RefreshCw className={className} />;
    case "signature":
      return <PenTool className={className} />;
    case "scan":
      return <ScanLine className={className} />;
    case "image-blur":
      return <EyeOff className={className} />;
    case "merge":
      return <Combine className={className} />;
    case "split":
      return <Scissors className={className} />;
    case "organizer":
      return <LayoutGrid className={className} />;
    case "compress-pdf":
      return <Minimize2 className={className} />;
    case "rotate":
      return <RotateCw className={className} />;
    case "watermark":
      return <Stamp className={className} />;
    case "images-to-pdf":
      return <FileImage className={className} />;
    case "pdf-to-images":
      return <FileOutput className={className} />;
    case "pdf-editor":
      return <FilePenLine className={className} />;
    case "pdf-to-word":
      return <FileText className={className} />;
    case "word-to-pdf":
      return <FileCheck2 className={className} />;
    case "pdf-to-pptx":
      return <Presentation className={className} />;
    case "pptx-to-pdf":
      return <FileUp className={className} />;
    case "office":
      return <FileSpreadsheet className={className} />;
    default:
      return <FileCode2 className={className} />;
  }
}
