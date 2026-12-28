import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSchedulerStore } from "../store/useSchedulerStore";
import { generateSchedule } from "../utils/scheduler";
import { Image as ImageIcon, Calendar, LayoutGrid, Loader2, FolderArchive, X } from "lucide-react";
import {
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  format,
  isSameMonth,
  startOfWeek,
  endOfWeek,
  parseISO,
  addMonths,
} from "date-fns";
import html2canvas from "html2canvas";
import { zipSync, strToU8 } from "fflate";
import toast from "react-hot-toast";
import { getClassColorTheme } from "../utils/classColor";

const getSafeFileBaseName = (schoolName: string) => {
  const safeName = schoolName.trim().replace(/[\\/:*?"<>|]/g, "");
  return safeName ? `${safeName}_시간표` : "school_schedule";
};

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1] || "";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

interface ApplicationDetails {
  hasPreviousExperience: boolean;
  hasFixedClassroom: boolean;
  needsNewGoBoards: boolean;
  requestedBoardSets: number | null;
  maxClassStudents: number | null;
  totalExpectedStudents: number | null;
  boardSupportNote: string;
  additionalNotes: string;
}

export default function Step5_Result() {
  const store = useSchedulerStore();
  const scheduleRef = useRef<HTMLDivElement>(null);
  const exportDialogRef = useRef<HTMLDialogElement>(null);

  const [viewMode, setViewMode] = useState<"grid" | "calendar">("grid");
  const [isExportingImage, setIsExportingImage] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isExportingZip, setIsExportingZip] = useState(false);

  // 추가 정보 모달 입력 상태
  const [hasPreviousExperience, setHasPreviousExperience] = useState<boolean | null>(null);
  const [hasFixedClassroom, setHasFixedClassroom] = useState<boolean | null>(null);
  const [needsNewGoBoards, setNeedsNewGoBoards] = useState(false);
  const [requestedBoardCount, setRequestedBoardCount] = useState("");
  const [maxClassStudents, setMaxClassStudents] = useState("");
  const [totalExpectedStudents, setTotalExpectedStudents] = useState("");
  const [additionalNotes, setAdditionalNotes] = useState("");
  const [showInlineSchoolInput, setShowInlineSchoolInput] = useState(false);
  const [exportFormError, setExportFormError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = exportDialogRef.current;
    if (!dialog) return;

    if (isExportModalOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isExportModalOpen]);

  // Safari 등 <dialog closedby="any"> 미지원 브라우저용 바깥 클릭 닫기 폴백
  useEffect(() => {
    const dialog = exportDialogRef.current;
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

  const schedule = useMemo(() => {
    return generateSchedule(
      store.classes,
      store.scheduleConfig.classSettings,
      store.weeklyPattern,
      store.scheduleConfig.holidays,
      store.schoolInfo.timeTable,
    );
  }, [store.classes, store.scheduleConfig, store.weeklyPattern, store.schoolInfo]);

  const scheduleSummary = useMemo(() => {
    const overallStartDate = schedule[0]?.date || "";
    const overallEndDate = schedule[schedule.length - 1]?.date || "";

    const grades = store.classes
      .map((cls) => {
        const gradePart = cls.name.split("-")[0];
        return gradePart ? `${gradePart}학년` : "";
      })
      .filter(Boolean);
    const targetGrades = [...new Set(grades)].sort((a, b) =>
      a.localeCompare(b, "ko", { numeric: true }),
    );

    const classDetails = store.classes.map((cls) => {
      const setting = store.scheduleConfig.classSettings[cls.id];
      const clsSchedule = schedule.filter((s) => s.classId === cls.id);

      return {
        className: cls.name,
        totalSessions: setting?.totalSessions || 0,
        startDate: clsSchedule[0]?.date || setting?.startDate || "",
        endDate: clsSchedule[clsSchedule.length - 1]?.date || "",
      };
    });

    const totalSessionsSum = classDetails.reduce((sum, item) => sum + item.totalSessions, 0);

    const validClassIds = new Set(store.classes.map((c) => c.id));
    const weeklySchedulePattern: Record<string, number[]> = {};
    ["월", "화", "수", "목", "금"].forEach((day) => {
      const dayPattern = store.weeklyPattern[day] || {};
      const activePeriods = Object.entries(dayPattern)
        .filter(([, classIds]) => classIds && classIds.some((id) => validClassIds.has(id)))
        .map(([period]) => parseInt(period, 10))
        .sort((a, b) => a - b);

      if (activePeriods.length > 0) {
        weeklySchedulePattern[day] = activePeriods;
      }
    });

    return {
      schoolName: store.schoolInfo.name.trim(),
      targetGrades,
      totalClasses: store.classes.length,
      totalSessionsSum,
      overallStartDate,
      overallEndDate,
      weeklySchedulePattern,
      classDetails,
    };
  }, [schedule, store.classes, store.scheduleConfig.classSettings, store.schoolInfo.name, store.weeklyPattern]);

  // Group by Date for columns
  const uniqueDates = useMemo(() => {
    const dates = Array.from(new Set(schedule.map((s) => s.date))).sort();
    return dates.map((date) => {
      const item = schedule.find((s) => s.date === date);
      return {
        date,
        dayOfWeek: item?.dayOfWeek || "",
      };
    });
  }, [schedule]);

  const chunkedDates = useMemo(() => {
    const chunkSize = 8;
    const chunks = [];
    for (let i = 0; i < uniqueDates.length; i += chunkSize) {
      chunks.push(uniqueDates.slice(i, i + chunkSize));
    }
    return chunks;
  }, [uniqueDates]);

  // Create lookup map: date -> period -> items[]
  const scheduleMap = useMemo(() => {
    const map: Record<string, Record<number, typeof schedule>> = {};
    schedule.forEach((item) => {
      if (!map[item.date]) map[item.date] = {};
      if (!map[item.date][item.period]) map[item.date][item.period] = [];
      map[item.date][item.period].push(item);
    });
    return map;
  }, [schedule]);

  const calendarMonths = useMemo(() => {
    if (schedule.length === 0) return [];

    const dates = schedule.map((s) => parseISO(s.date));
    const minDate = new Date(Math.min(...dates.map((d) => d.getTime())));
    const maxDate = new Date(Math.max(...dates.map((d) => d.getTime())));

    const startMonth = startOfMonth(minDate);
    const endMonth = endOfMonth(maxDate);

    const monthIntervals = [];
    let cur = startMonth;
    let safety = 0;
    while (cur <= endMonth && safety < 24) {
      monthIntervals.push(cur);
      cur = addMonths(cur, 1);
      safety++;
    }
    return monthIntervals;
  }, [schedule]);

  // Groups of periods for calendar text
  const formatPeriods = (periods: number[]) => {
    if (!periods || periods.length === 0) return "";
    const sorted = [...new Set(periods)].sort((a, b) => a - b);
    const result = [];
    let start = sorted[0];
    let end = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] === end + 1) {
        end = sorted[i];
      } else {
        if (start === end) result.push(`${start}`);
        else result.push(`${start}~${end}`);
        start = sorted[i];
        end = sorted[i];
      }
    }
    if (start === end) result.push(`${start}`);
    else result.push(`${start}~${end}`);
    return result.join(", ") + "교시";
  };

  const buildApplicationDetails = (): ApplicationDetails => {
    const prevExp = hasPreviousExperience === true;
    const fixedRoom = hasFixedClassroom === true;
    const parsedRequested = requestedBoardCount.trim() ? Number(requestedBoardCount) : null;
    const parsedMaxClass = maxClassStudents.trim() ? Number(maxClassStudents) : null;
    const parsedTotalStudents = totalExpectedStudents.trim() ? Number(totalExpectedStudents) : null;

    let boardSupportNote = "";
    let requestedBoardSets: number | null = null;

    if (prevExp) {
      if (needsNewGoBoards && parsedRequested) {
        requestedBoardSets = parsedRequested;
        boardSupportNote = `기존 참여 학교 - 바둑판 ${parsedRequested}세트 신규 요청`;
      } else {
        boardSupportNote = "기존 참여 학교 - 기존 보유 바둑판 활용 (신규 요청 없음)";
      }
    } else if (fixedRoom && parsedMaxClass) {
      requestedBoardSets = Math.ceil(parsedMaxClass / 2);
      boardSupportNote = `신규 학교(고정 교실 있음) - 최대 학급 인원 ${parsedMaxClass}명 기준 약 ${requestedBoardSets}세트 지원 대상 (2인 1세트)`;
    } else {
      boardSupportNote = parsedTotalStudents
        ? `신규 학교(고정 교실 없음) - 지원 수량 협의 대상 (참고 전체/예상 인원 ${parsedTotalStudents}명)`
        : "신규 학교(고정 교실 없음) - 지원 수량 협의 대상";
    }

    return {
      hasPreviousExperience: prevExp,
      hasFixedClassroom: fixedRoom,
      needsNewGoBoards: prevExp ? needsNewGoBoards : false,
      requestedBoardSets,
      maxClassStudents: !prevExp && fixedRoom ? parsedMaxClass : null,
      totalExpectedStudents: !prevExp && !fixedRoom ? parsedTotalStudents : null,
      boardSupportNote,
      additionalNotes: additionalNotes.trim(),
    };
  };

  const buildExportData = (applicationInfo: ApplicationDetails) => {
    const cleanSchedule = schedule.map(({ date, dayOfWeek, period, startTime, endTime, className, sessionNumber }) => ({
      date,
      dayOfWeek,
      period,
      startTime,
      endTime,
      className,
      sessionNumber,
    }));

    return {
      metadata: {
        ...scheduleSummary,
        applicationInfo,
      },
      schedule: cleanSchedule,
    };
  };

  const buildSummaryText = (applicationInfo: ApplicationDetails): string => {
    const patternLines = Object.entries(scheduleSummary.weeklySchedulePattern).map(
      ([day, periods]) => `  - ${day}요일: ${periods.join(", ")}교시`,
    );

    const lines = [
      "========================================",
      "창체활동 시간표 제출 요약",
      "========================================",
      `학교명: ${scheduleSummary.schoolName || "미입력"}`,
      `대상 학년: ${scheduleSummary.targetGrades.join(", ") || "-"}`,
      `총 학급 수: ${scheduleSummary.totalClasses}개 반`,
      `총 수업 차시 합계: ${scheduleSummary.totalSessionsSum}차시`,
      `전체 수업 기간: ${scheduleSummary.overallStartDate || "-"} ~ ${scheduleSummary.overallEndDate || "-"}`,
      "",
      "[요일별 주간 수업 교시]",
      ...(patternLines.length > 0 ? patternLines : ["  - 배정된 수업 없음"]),
      "",
      "[학급별 일정 요약]",
      ...scheduleSummary.classDetails.map(
        (c) => `  - ${c.className}: ${c.totalSessions}차시 (${c.startDate || "-"} ~ ${c.endDate || "-"})`,
      ),
      "",
      "[학교 환경 및 바둑판 지원 확인]",
      `  - 기존 수업 참여 여부: ${applicationInfo.hasPreviousExperience ? "예 (기존 참여 학교)" : "아니오 (신규 학교)"}`,
      `  - 고정 교실 진행 가능 여부: ${applicationInfo.hasFixedClassroom ? "예 (거치 가능)" : "아니오"}`,
      `  - 바둑판 지원 구분: ${applicationInfo.boardSupportNote}`,
      "",
      "[추가 멘트]",
      applicationInfo.additionalNotes || "(없음)",
      "========================================",
    ];

    return lines.join("\n");
  };

  const captureScheduleImageDataUrl = async (): Promise<string> => {
    if (!scheduleRef.current) {
      throw new Error("Schedule element is not mounted");
    }

    const element = scheduleRef.current;
    const clone = element.cloneNode(true) as HTMLElement;

    try {
      clone.style.position = "absolute";
      clone.style.top = "-9999px";
      clone.style.left = "-9999px";
      clone.style.width = "max-content";
      clone.style.height = "auto";
      clone.style.maxHeight = "none";
      clone.style.overflow = "visible";
      clone.style.zIndex = "-1000";

      const scrollableContainer = clone.querySelector(".overflow-auto");
      if (scrollableContainer instanceof HTMLElement) {
        scrollableContainer.style.overflow = "visible";
        scrollableContainer.style.height = "auto";
        scrollableContainer.style.flex = "none";
      }

      const stickyElements = clone.querySelectorAll(".sticky");
      stickyElements.forEach((el) => {
        if (el instanceof HTMLElement) {
          el.style.position = "static";
          el.style.left = "auto";
          el.style.top = "auto";
          el.style.zIndex = "auto";
          el.style.boxShadow = "none";
        }
      });

      // html2canvas fillText가 Pretendard 폰트 메트릭에서 텍스트를 아래로 치우쳐 그리는 현상 보정
      const scheduleCards = clone.querySelectorAll('[data-schedule-card="true"]');
      scheduleCards.forEach((el) => {
        if (el instanceof HTMLElement) {
          el.style.paddingTop = "3px";
          el.style.paddingBottom = "11px";
        }
      });

      await document.fonts.ready;
      document.body.appendChild(clone);

      const canvas = await html2canvas(clone, {
        scale: 2,
        useCORS: true,
        backgroundColor: "#ffffff",
        windowWidth: clone.scrollWidth,
        windowHeight: clone.scrollHeight,
      });

      return canvas.toDataURL("image/png");
    } finally {
      clone.remove();
    }
  };

  const handleExportImage = async () => {
    if (!scheduleRef.current || isExportingImage) return;

    setIsExportingImage(true);
    try {
      const dataUrl = await captureScheduleImageDataUrl();
      const baseName = getSafeFileBaseName(store.schoolInfo.name);
      const link = document.createElement("a");
      link.download = `${baseName}${viewMode === "calendar" ? "_달력형" : ""}.png`;
      link.href = dataUrl;
      link.click();
      toast.success("시간표 이미지가 저장되었습니다.");
    } catch (error) {
      console.error("Export failed:", error);
      toast.error("이미지 저장 중 오류가 발생했습니다.");
    } finally {
      setIsExportingImage(false);
    }
  };

  const handleOpenExportModal = () => {
    if (schedule.length === 0) {
      toast.error("저장할 시간표가 없습니다. 이전 단계의 입력을 확인해주세요.");
      return;
    }
    if (viewMode !== "grid") {
      setViewMode("grid");
    }
    setShowInlineSchoolInput(!store.schoolInfo.name.trim());
    setExportFormError(null);
    setIsExportModalOpen(true);
  };

  const handleExportZipSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isExportingZip) return;

    setExportFormError(null);

    if (hasPreviousExperience === null) {
      setExportFormError("기존 바둑 창체 사업 참여 여부를 선택해주세요.");
      return;
    }

    if (hasFixedClassroom === null) {
      setExportFormError("고정 교실 진행 가능 여부를 선택해주세요.");
      return;
    }

    if (hasPreviousExperience && needsNewGoBoards) {
      const count = Number(requestedBoardCount);
      if (!requestedBoardCount.trim() || !Number.isInteger(count) || count < 1) {
        setExportFormError("추가 필요한 바둑판 수량을 1 이상의 정수로 입력해주세요.");
        return;
      }
    }

    if (!hasPreviousExperience && hasFixedClassroom) {
      const students = Number(maxClassStudents);
      if (!maxClassStudents.trim() || !Number.isInteger(students) || students < 1) {
        setExportFormError("가장 인원이 많은 학급의 학생 수를 1 이상의 정수로 입력해주세요.");
        return;
      }
    }

    if (!hasPreviousExperience && !hasFixedClassroom && totalExpectedStudents.trim() !== "") {
      const total = Number(totalExpectedStudents);
      if (!Number.isInteger(total) || total < 1) {
        setExportFormError("참고용 예상 참여 학생 수는 1 이상의 정수로 입력해주세요.");
        return;
      }
    }

    setIsExportingZip(true);
    try {
      const applicationInfo = buildApplicationDetails();
      const exportData = buildExportData(applicationInfo);
      const summaryText = buildSummaryText(applicationInfo);
      const imageDataUrl = await captureScheduleImageDataUrl();

      const baseName = getSafeFileBaseName(store.schoolInfo.name);
      const zipEntries: Record<string, Uint8Array> = {
        [`${baseName}.png`]: dataUrlToUint8Array(imageDataUrl),
        [`${baseName}.json`]: strToU8(JSON.stringify(exportData, null, 2)),
        [`${baseName}_신청요약.txt`]: strToU8(summaryText),
      };

      const zippedBytes = zipSync(zipEntries, { level: 6 });
      const blob = new Blob([new Uint8Array(zippedBytes)], { type: "application/zip" });
      const url = URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.download = `${baseName}_제출용.zip`;
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      setIsExportModalOpen(false);
      toast.success("저장되었습니다. 내려받은 .zip 파일을 신청서에 안내된 메일로 보내주세요.", { duration: 5000 });
    } catch (error) {
      console.error("ZIP export failed:", error);
      setExportFormError("압축 파일 생성 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.");
    } finally {
      setIsExportingZip(false);
    }
  };

  const isBusy = isExportingImage || isExportingZip;
  const estimatedSetsForNewFixed =
    maxClassStudents.trim() && Number.isInteger(Number(maxClassStudents)) && Number(maxClassStudents) >= 1
      ? Math.ceil(Number(maxClassStudents) / 2)
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight [text-wrap:balance]">시간표</h2>
        <div className="flex flex-wrap gap-2.5 items-center">
          <div className="flex bg-slate-100 rounded-xl p-1 mr-1 border border-slate-200/80">
            <button
              type="button"
              aria-pressed={viewMode === "grid"}
              onClick={() => setViewMode("grid")}
              className={`flex items-center px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                viewMode === "grid"
                  ? "bg-white text-primary shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <LayoutGrid className="w-4 h-4 mr-1.5" aria-hidden="true" />표
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "calendar"}
              onClick={() => setViewMode("calendar")}
              className={`flex items-center px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                viewMode === "calendar"
                  ? "bg-white text-primary shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Calendar className="w-4 h-4 mr-1.5" aria-hidden="true" />
              달력형
            </button>
          </div>
          <button
            type="button"
            onClick={handleOpenExportModal}
            disabled={isBusy}
            className="btn-primary"
          >
            <FolderArchive className="w-4 h-4" aria-hidden="true" />
            제출용 파일 저장 (.zip)
          </button>
          <button
            type="button"
            onClick={handleExportImage}
            disabled={isBusy}
            className="btn-secondary"
          >
            {isExportingImage ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                이미지 생성 중...
              </>
            ) : (
              <>
                <ImageIcon className="w-4 h-4" aria-hidden="true" />
                이미지로 저장
              </>
            )}
          </button>
        </div>
      </div>

      <div className="tip-box">
        <p className="font-semibold text-slate-900">
          <strong className="font-semibold text-slate-900">제출용 파일 저장 (.zip)</strong>으로 내려받은 압축 파일을 신청서에 안내된 메일로 보내주세요.
        </p>
        <p className="text-slate-600 mt-0.5">
          달력형 보기는 학교 담당 선생님 참고용이며, 개인 보관이 필요하면 이미지로 저장을 이용해 주세요.
        </p>
      </div>

      <div
        className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col max-h-[80vh]"
        ref={scheduleRef}
      >
        <div className="p-5 sm:p-6 border-b border-slate-200 bg-slate-50 flex-shrink-0">
          <h3 className="text-xl sm:text-2xl font-bold text-center text-slate-900">
            {store.schoolInfo.name ? `${store.schoolInfo.name} 시간표` : "시간표"}
          </h3>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-label="생성된 시간표"
          className="overflow-auto flex-1 relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
        >
          {schedule.length === 0 ? (
            <div className="p-12 text-center text-slate-500">
              생성된 시간표가 없습니다. 이전 단계에서 필요한 정보들을 기입하였는지 확인해보세요.
            </div>
          ) : viewMode === "grid" ? (
            <div className="space-y-12 pb-8">
              {chunkedDates.map((datesChunk, chunkIdx) => {
                let maxPeriod = 0;
                datesChunk.forEach((d) => {
                  const daySchedule = scheduleMap[d.date];
                  if (daySchedule) {
                    Object.keys(daySchedule).forEach((pStr) => {
                      const p = Number(pStr);
                      if (daySchedule[p] && daySchedule[p].length > 0) {
                        maxPeriod = Math.max(maxPeriod, p);
                      }
                    });
                  }
                });

                const activeTimeTable = store.schoolInfo.timeTable.filter((period) => period.period <= maxPeriod);

                return (
                  <div key={chunkIdx} className="w-full">
                    <table className="w-full border-separate border-spacing-0 text-sm text-left">
                      <thead className="text-xs text-slate-700 bg-slate-100 sticky top-0 z-20 shadow-sm">
                        <tr>
                          <th scope="col" className="px-4 py-3 border-b border-t border-r border-slate-200 bg-slate-100 sticky left-0 z-30 w-24 text-center">
                            교시 / 날짜
                          </th>
                          {datesChunk.map((d) => (
                            <th
                              key={d.date}
                              scope="col"
                              className="px-4 py-3 border-b border-t border-slate-200 bg-slate-100 min-w-[120px] text-center whitespace-nowrap tabular-nums"
                            >
                              <div className="font-bold text-slate-900">{d.date}</div>
                              <div className="text-slate-600">({d.dayOfWeek})</div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="bg-white">
                        {activeTimeTable.map((period) => (
                          <tr key={period.period} className="bg-white hover:bg-slate-50/70">
                            <th scope="row" className="px-4 py-3 border-b border-r border-slate-200 bg-slate-50 font-semibold text-slate-800 text-center sticky left-0 z-10 tabular-nums">
                              {period.period}교시
                              <div className="text-xs text-slate-500 font-normal mt-1 tabular-nums">
                                {period.start}
                                <br />
                                {period.end}
                              </div>
                            </th>
                            {datesChunk.map((d) => {
                              const items = scheduleMap[d.date]?.[period.period] || [];
                              return (
                                <td
                                  key={`${d.date}-${period.period}`}
                                  className="px-2 py-2 border-b border-r border-slate-200/70 text-center align-top h-24"
                                >
                                  <div className="flex flex-col gap-1">
                                    {items.map((item, idx) => {
                                      const theme = getClassColorTheme(item.className);
                                      return (
                                        <div
                                          key={idx}
                                          data-schedule-card="true"
                                          className={`flex flex-col justify-center gap-0.5 px-2.5 py-1.5 rounded-md text-xs leading-tight shadow-sm text-left tabular-nums ${theme.badge}`}
                                        >
                                          <div className="text-sm font-bold leading-tight">{item.className}</div>
                                          <div className="opacity-90 text-xs leading-tight">
                                            {item.sessionNumber}/
                                            {store.scheduleConfig.classSettings[item.classId]?.totalSessions || "?"}차시
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-6 sm:p-8 space-y-12 bg-white">
              {calendarMonths.map((monthDate, idx) => {
                const monthStart = startOfMonth(monthDate);
                const monthEnd = endOfMonth(monthDate);
                const startDate = startOfWeek(monthStart);
                const endDate = endOfWeek(monthEnd);

                const calendarDays = eachDayOfInterval({ start: startDate, end: endDate });

                return (
                  <div key={idx} className="mb-10 page-break-inside-avoid">
                    <h4 className="text-2xl font-bold mb-6 text-center text-slate-900 tracking-tight tabular-nums">
                      {format(monthDate, "yyyy년 M월")}
                    </h4>
                    <div className="border border-slate-300 rounded-xl overflow-hidden shadow-sm">
                      <div className="grid grid-cols-7 bg-slate-100 border-b border-slate-300">
                        {["일", "월", "화", "수", "목", "금", "토"].map((day, dayIdx) => (
                          <div
                            key={day}
                            className={`py-3 text-center text-sm font-bold border-r last:border-r-0 border-slate-300
                              ${dayIdx === 0 ? "text-red-600" : dayIdx === 6 ? "text-primary" : "text-slate-700"}`}
                          >
                            {day}
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-7 gap-px bg-slate-300">
                        {calendarDays.map((dayDate, dayIdx) => {
                          const dateStr = format(dayDate, "yyyy-MM-dd");
                          const isCurrentMonth = isSameMonth(dayDate, monthDate);

                          const daySchedulePeriods = schedule.filter((s) => s.date === dateStr).map((s) => s.period);
                          const highlightText = formatPeriods(daySchedulePeriods);

                          const isSunday = dayDate.getDay() === 0;
                          const isSaturday = dayDate.getDay() === 6;

                          return (
                            <div
                              key={dayIdx}
                              className={`min-h-[120px] p-3 flex flex-col ${isCurrentMonth ? "bg-white" : "bg-slate-50"}`}
                            >
                              <div
                                className={`text-base font-bold mb-2 tabular-nums
                                ${
                                  !isCurrentMonth
                                    ? "text-slate-400"
                                    : isSunday
                                      ? "text-red-600"
                                      : isSaturday
                                        ? "text-primary"
                                        : "text-slate-800"
                                }`}
                              >
                                {dayDate.getDate()}
                              </div>
                              {highlightText && isCurrentMonth && (
                                <div className="mt-auto mb-auto w-full">
                                  <div className="bg-primary-soft text-primary text-sm font-bold px-3 py-2 rounded-lg text-center border border-primary/20 shadow-sm mx-1 tabular-nums">
                                    {highlightText}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 제출용 압축 파일 추가 정보 입력 모달 */}
      <dialog
        ref={exportDialogRef}
        aria-labelledby="export-modal-title"
        onClose={() => setIsExportModalOpen(false)}
        className="p-0 rounded-2xl shadow-xl border border-slate-200 w-[calc(100%-2rem)] max-w-2xl max-h-[90dvh] overflow-y-auto bg-white"
        {...({ closedby: "any" } as Record<string, string>)}
      >
        {isExportModalOpen && (
          <form onSubmit={handleExportZipSubmit} noValidate className="p-5 sm:p-6 space-y-6">
            <div className="flex items-center justify-between gap-4">
              <h1 id="export-modal-title" className="text-lg sm:text-xl font-bold text-slate-900">
                제출용 파일 저장
              </h1>
              <button
                type="button"
                onClick={() => setIsExportModalOpen(false)}
                disabled={isExportingZip}
                aria-label="닫기"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-50"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* 1. 제출 내용 확인 */}
            <section className="space-y-2.5">
              <h2 className="text-sm font-bold text-slate-900">1. 제출 내용 확인</h2>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-sm space-y-3">
                {showInlineSchoolInput && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2">
                    <label
                      htmlFor="modal-school-name"
                      className="block text-xs font-semibold text-amber-900"
                    >
                      학교 이름이 비어 있습니다. 저장 파일명에 반영되도록 입력해주세요.
                    </label>
                    <input
                      id="modal-school-name"
                      type="text"
                      value={store.schoolInfo.name}
                      onChange={(e) => store.setSchoolName(e.target.value)}
                      placeholder="예: 한국초등학교"
                      className="input-base w-full py-1.5"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-slate-700 tabular-nums">
                  <div>
                    <span className="text-slate-500">학교명:</span>{" "}
                    <span className="font-medium text-slate-900">{scheduleSummary.schoolName || "미입력"}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">대상 학년:</span>{" "}
                    <span className="font-medium text-slate-900">{scheduleSummary.targetGrades.join(", ") || "-"}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">학급 수:</span>{" "}
                    <span className="font-medium text-slate-900">{scheduleSummary.totalClasses}개 반</span>
                  </div>
                  <div>
                    <span className="text-slate-500">총 차시:</span>{" "}
                    <span className="font-medium text-slate-900">{scheduleSummary.totalSessionsSum}차시</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-500">수업 기간:</span>{" "}
                    <span className="font-medium text-slate-900">
                      {scheduleSummary.overallStartDate || "-"} ~ {scheduleSummary.overallEndDate || "-"}
                    </span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-500">주간 수업:</span>{" "}
                    <span className="font-medium text-slate-900">
                      {Object.entries(scheduleSummary.weeklySchedulePattern)
                        .map(([day, periods]) => `${day}(${periods.join(",")}교시)`)
                        .join(" · ") || "-"}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* 2. 바둑판 지원 확인 */}
            <section className="space-y-4">
              <h2 className="text-sm font-bold text-slate-900">
                2. 바둑판 지원 확인 <span className="text-red-600">*</span>
              </h2>

              <div className="space-y-2">
                <p className="text-sm font-medium text-slate-800">
                  기존에 바둑 창체 사업에 참여한 적이 있나요?
                </p>
                <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="기존 사업 참여 여부">
                  <button
                    type="button"
                    aria-pressed={hasPreviousExperience === false}
                    onClick={() => {
                      setHasPreviousExperience(false);
                      setNeedsNewGoBoards(false);
                      setRequestedBoardCount("");
                      setExportFormError(null);
                    }}
                    className={`px-3.5 py-2.5 rounded-xl border text-sm font-semibold text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                      hasPreviousExperience === false
                        ? "border-primary bg-primary-soft/70 text-primary"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    처음 참여 (신규)
                  </button>
                  <button
                    type="button"
                    aria-pressed={hasPreviousExperience === true}
                    onClick={() => {
                      setHasPreviousExperience(true);
                      setMaxClassStudents("");
                      setTotalExpectedStudents("");
                      setExportFormError(null);
                    }}
                    className={`px-3.5 py-2.5 rounded-xl border text-sm font-semibold text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                      hasPreviousExperience === true
                        ? "border-primary bg-primary-soft/70 text-primary"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    기존 참여 학교
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium text-slate-800">
                  고정 교실에서 수업을 진행할 수 있나요?
                </p>
                <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="고정 교실 진행 가능 여부">
                  <button
                    type="button"
                    aria-pressed={hasFixedClassroom === true}
                    onClick={() => {
                      setHasFixedClassroom(true);
                      setTotalExpectedStudents("");
                      setExportFormError(null);
                    }}
                    className={`px-3.5 py-2.5 rounded-xl border text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                      hasFixedClassroom === true
                        ? "border-primary bg-primary-soft/70 text-primary"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <div className="text-sm font-semibold">고정 교실 가능</div>
                    <div className="text-xs opacity-80 mt-0.5">바둑판 거치 사용 가능</div>
                  </button>
                  <button
                    type="button"
                    aria-pressed={hasFixedClassroom === false}
                    onClick={() => {
                      setHasFixedClassroom(false);
                      setMaxClassStudents("");
                      setExportFormError(null);
                    }}
                    className={`px-3.5 py-2.5 rounded-xl border text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                      hasFixedClassroom === false
                        ? "border-primary bg-primary-soft/70 text-primary"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <div className="text-sm font-semibold">이동 수업</div>
                    <div className="text-xs opacity-80 mt-0.5">고정 교실 없음</div>
                  </button>
                </div>
              </div>

              {/* 선택에 따른 조건부 바둑판 입력 */}
              {hasPreviousExperience === true && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <p className="text-xs font-semibold text-slate-700">
                    학생 바둑판을 추가로 지원받아야 하나요?
                  </p>
                  <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="바둑판 추가 지원 필요 여부">
                    <button
                      type="button"
                      aria-pressed={!needsNewGoBoards}
                      onClick={() => {
                        setNeedsNewGoBoards(false);
                        setRequestedBoardCount("");
                        setExportFormError(null);
                      }}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                        !needsNewGoBoards
                          ? "border-primary bg-white text-primary"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      기존 보유분 사용
                    </button>
                    <button
                      type="button"
                      aria-pressed={needsNewGoBoards}
                      onClick={() => {
                        setNeedsNewGoBoards(true);
                        setExportFormError(null);
                      }}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                        needsNewGoBoards
                          ? "border-primary bg-white text-primary"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      추가 지원 필요
                    </button>
                  </div>

                  {needsNewGoBoards && (
                    <div className="space-y-2 pt-1">
                      <div>
                        <label
                          htmlFor="input-requested-boards"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          추가 필요한 바둑판 수량 (세트) <span className="text-red-600">*</span>
                        </label>
                        <input
                          id="input-requested-boards"
                          type="number"
                          inputMode="numeric"
                          min="1"
                          value={requestedBoardCount}
                          onChange={(e) => {
                            setRequestedBoardCount(e.target.value);
                            setExportFormError(null);
                          }}
                          placeholder="예: 12"
                          className="input-base w-36 py-1.5 tabular-nums"
                        />
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        2명이 한 세트를 사용하며, 고정 교실에서 수업을 진행하는 경우 인원이 가장 많은 학급 기준으로 지원됩니다.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {hasPreviousExperience === false && hasFixedClassroom === true && (
                <div className="rounded-xl border border-primary/20 bg-primary-soft/50 p-4 space-y-2.5">
                  <p className="text-xs text-slate-700 leading-relaxed">
                    <strong>신규 학교 (고정 교실 가능):</strong> 전체 학급 중 인원이 가장 많은 학급의 학생 수를 2로 나누어 바둑판 세트가 지급됩니다.
                  </p>
                  <div>
                    <label
                      htmlFor="input-max-class-students"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      가장 인원이 많은 학급의 학생 수 (명) <span className="text-red-600">*</span>
                    </label>
                    <div className="flex items-center gap-3">
                      <input
                        id="input-max-class-students"
                        type="number"
                        inputMode="numeric"
                        min="1"
                        value={maxClassStudents}
                        onChange={(e) => {
                          setMaxClassStudents(e.target.value);
                          setExportFormError(null);
                        }}
                        placeholder="예: 24"
                        className="input-base w-32 py-1.5 tabular-nums"
                      />
                      {estimatedSetsForNewFixed !== null && (
                        <span className="text-xs font-semibold text-primary tabular-nums">
                          예상 지원: 약 {estimatedSetsForNewFixed}세트
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {hasPreviousExperience === false && hasFixedClassroom === false && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-2.5">
                  <p className="text-xs text-slate-700 leading-relaxed">
                    <strong>신규 학교 (이동 수업):</strong> 바둑판 지원 수량은 <strong>협의 대상</strong>입니다. 학급이 많지 않으면 전체 인원 수 ÷ 2 기준으로 지급될 수 있습니다.
                  </p>
                  <div>
                    <label
                      htmlFor="input-total-students"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      참고용 예상 참여 학생 수 (선택)
                    </label>
                    <input
                      id="input-total-students"
                      type="number"
                      inputMode="numeric"
                      min="1"
                      value={totalExpectedStudents}
                      onChange={(e) => {
                        setTotalExpectedStudents(e.target.value);
                        setExportFormError(null);
                      }}
                      placeholder="예: 60"
                      className="input-base w-36 py-1.5 tabular-nums"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* 3. 추가 전달 사항 */}
            <section>
              <label htmlFor="textarea-additional-notes" className="block text-sm font-bold text-slate-900 mb-2">
                3. 추가 전달 사항 <span className="font-normal text-slate-500">(선택)</span>
              </label>
              <textarea
                id="textarea-additional-notes"
                rows={3}
                value={additionalNotes}
                onChange={(e) => setAdditionalNotes(e.target.value)}
                placeholder="강사 매칭이나 수업 진행과 관련해 전달할 내용이 있다면 자유롭게 적어주세요."
                className="input-base w-full resize-y"
              />
            </section>

            {exportFormError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700"
              >
                {exportFormError}
              </div>
            )}

            <div className="pt-3 border-t border-slate-200 space-y-3">
              <p className="text-xs text-slate-500">
                포함 파일: 시간표 이미지(.png) · 데이터(.json) · 신청 요약서(.txt)
              </p>
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsExportModalOpen(false)}
                  disabled={isExportingZip}
                  className="btn-secondary px-4"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={isExportingZip}
                  className="btn-primary px-5"
                >
                  {isExportingZip ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      압축 파일 생성 중...
                    </>
                  ) : (
                    <>
                      <FolderArchive className="w-4 h-4" aria-hidden="true" />
                      제출용 파일 저장 (.zip)
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
