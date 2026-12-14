import { useEffect, useRef } from "react";
import { X } from "lucide-react";

interface GuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const YOUTUBE_EMBED_URL = "https://www.youtube.com/embed/MRA4jPy4PRs?si=xD9C7k9AcXd4SqI_";

export default function GuideModal({ isOpen, onClose }: GuideModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Safari 등 <dialog closedby="any"> 미지원 브라우저용 바깥 클릭 닫기 폴백
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;

    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const handlePointerDown = (e: PointerEvent) => {
      pressedOutside = outside(e);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (pressedOutside && outside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener("pointerdown", handlePointerDown);
    dialog.addEventListener("pointerup", handlePointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", handlePointerDown);
      dialog.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="guide-modal-title"
      onClose={onClose}
      className="p-0 rounded-2xl shadow-xl border border-slate-200 w-[calc(100%-2rem)] max-w-4xl max-h-[90dvh] overflow-y-auto bg-white"
      {...({ closedby: "any" } as Record<string, string>)}
    >
      {isOpen && (
        <div className="p-4 sm:p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h1 id="guide-modal-title" className="text-lg sm:text-xl font-bold text-slate-900">
                사용법 가이드 영상
              </h1>
            </div>
            <form method="dialog">
              <button
                type="submit"
                aria-label="닫기"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </form>
          </div>

          <div className="aspect-video w-full rounded-xl overflow-hidden bg-slate-900 border border-slate-200">
            <iframe
              className="w-full h-full border-0"
              src={YOUTUBE_EMBED_URL}
              title="YouTube video player"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          </div>

          <div className="mt-4 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-xs text-slate-500">ESC 키를 누르거나 바깥 영역을 클릭하면 창이 닫힙니다.</p>
            <form method="dialog" className="flex justify-end">
              <button type="submit" autoFocus className="btn-secondary px-5">
                닫기
              </button>
            </form>
          </div>
        </div>
      )}
    </dialog>
  );
}
