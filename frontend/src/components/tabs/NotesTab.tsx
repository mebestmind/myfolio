"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/api";

interface NotesTabProps {
  notes: any[];
  onReload: () => void;
}

const CATEGORIES = ["전체", "위클리", "메모", "영상", "리서치"];

export default function NotesTab({ notes, onReload }: NotesTabProps) {
  const [cat, setCat] = useState("전체");
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [newCat, setNewCat] = useState("메모");
  const [source, setSource] = useState("");

  const filtered = cat === "전체" ? notes : notes.filter((n) => n.category === cat);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    await api.createNote({
      category: newCat,
      title: title.trim(),
      content: content.trim(),
      source: source.trim() || "내 투자노트",
    });
    setTitle("");
    setContent("");
    setSource("");
    setShowForm(false);
    onReload();
  };

  const handleDelete = async (id: number) => {
    if (!confirm("이 노트를 삭제할까요?")) return;
    await api.deleteNote(id);
    onReload();
  };

  return (
    <div className="space-y-3 pb-6">
      {/* 상단 필터 칩 (IMG_2236 스타일) */}
      <div className="bg-[#102C6B] px-4 pb-3 pt-1 flex items-center justify-between gap-2">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => setCat(c)}
              className={`px-3 py-1 rounded-full text-xs font-bold shrink-0 transition ${
                cat === c ? "bg-white text-[#102C6B]" : "bg-white/15 text-blue-100"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="shrink-0 bg-[#2557D6] text-white p-1.5 rounded-full hover:bg-[#3B6CE6]"
          title="새 투자노트 작성"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 space-y-3">
        {showForm && (
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl p-4 shadow-sm border border-blue-100 space-y-2.5"
          >
            <div className="flex gap-2">
              <select
                value={newCat}
                onChange={(e) => setNewCat(e.target.value)}
                className="border border-slate-200 rounded-xl px-2.5 py-2 text-xs bg-white font-semibold"
              >
                <option>메모</option>
                <option>위클리</option>
                <option>영상</option>
                <option>리서치</option>
              </select>
              <input
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="출처 (예: 유튜브, 리포트)"
                className="flex-1 border border-slate-200 rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="제목 (예: 삼성전자 4분기 실적 복기)"
              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm font-semibold"
              required
            />
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={3}
              placeholder="투자 아이디어, 매수/매도 이유, 복기 내용을 기록하세요..."
              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs"
              required
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500"
              >
                취소
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[#2557D6] text-white text-xs font-bold"
              >
                저장
              </button>
            </div>
          </form>
        )}

        {filtered.map((n) => (
          <article key={n.id} className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-[#2557D6]">
                  {n.category}
                </span>
                <span className="text-[11px] text-slate-400">{n.source}</span>
              </div>
              <button
                onClick={() => handleDelete(n.id)}
                className="text-slate-300 hover:text-red-500"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <h3 className="text-sm font-bold text-slate-900">{n.title}</h3>
            <p className="text-xs text-slate-600 mt-1.5 whitespace-pre-line leading-relaxed">
              {n.content}
            </p>
          </article>
        ))}
      </div>
    </div>
  );
}
