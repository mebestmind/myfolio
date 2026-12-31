"use client";

import { useState } from "react";
import { Plus, Trash2, Pencil, Search, ExternalLink } from "lucide-react";
import { api } from "@/lib/api";

interface NotesTabProps {
  notes: any[];
  onReload: () => void;
}

const CATEGORIES = ["전체", "위클리", "메모", "영상", "리서치"];

export default function NotesTab({ notes, onReload }: NotesTabProps) {
  const [cat, setCat] = useState("전체");
  const [searchQ, setSearchQ] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [newCat, setNewCat] = useState("메모");
  const [source, setSource] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [tags, setTags] = useState("");

  const q = searchQ.trim().toLowerCase();
  const filtered = notes.filter((n) => {
    if (cat !== "전체" && n.category !== cat) return false;
    if (!q) return true;
    const hay = `${n.title || ""} ${n.content || ""} ${n.source || ""} ${n.tags || ""}`.toLowerCase();
    return hay.includes(q);
  });

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setContent("");
    setNewCat("메모");
    setSource("");
    setSourceUrl("");
    setTags("");
    setShowForm(false);
  };

  const openNew = () => {
    if (showForm && editingId === null) {
      resetForm();
      return;
    }
    setEditingId(null);
    setTitle("");
    setContent("");
    setNewCat("메모");
    setSource("");
    setSourceUrl("");
    setTags("");
    setShowForm(true);
  };

  const openEdit = (n: any) => {
    setEditingId(n.id);
    setNewCat(n.category || "메모");
    setTitle(n.title || "");
    setContent(n.content || "");
    setSource(n.source || "");
    setSourceUrl(n.source_url || "");
    setTags(n.tags || "");
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    const payload = {
      category: newCat,
      title: title.trim(),
      content: content.trim(),
      source: source.trim() || "내 투자노트",
      source_url: sourceUrl.trim(),
      tags: tags.trim(),
    };
    if (editingId !== null) {
      await api.updateNote(editingId, payload);
    } else {
      await api.createNote(payload);
    }
    resetForm();
    onReload();
  };

  const handleDelete = async (id: number) => {
    if (!confirm("이 노트를 삭제할까요?")) return;
    await api.deleteNote(id);
    onReload();
  };

  return (
    <div className="space-y-3 pb-6">
      {/* 상단 필터 칩 */}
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
          onClick={openNew}
          className="shrink-0 bg-[#2557D6] text-white p-1.5 rounded-full hover:bg-[#3B6CE6]"
          title="새 투자노트 작성"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 space-y-3">
        {/* 키워드 · 태그 검색 */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="제목, 내용, #태그로 검색..."
            className="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs shadow-sm"
          />
        </div>

        {showForm && (
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl p-4 shadow-sm border border-blue-100 space-y-2.5"
          >
            <div className="text-xs font-extrabold text-[#102C6B]">
              {editingId !== null ? "투자노트 수정" : "새 투자노트 작성"}
            </div>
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
            <div className="grid grid-cols-2 gap-2">
              <input
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="참고 링크 URL (선택)"
                className="border border-slate-200 rounded-xl px-3 py-2 text-xs"
              />
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="태그 (콤마 구분: 반도체,배당)"
                className="border border-slate-200 rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500"
              >
                취소
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[#2557D6] text-white text-xs font-bold"
              >
                {editingId !== null ? "수정 저장" : "저장"}
              </button>
            </div>
          </form>
        )}

        {filtered.length === 0 ? (
          <div className="bg-white rounded-2xl p-6 text-center text-xs text-slate-400 border border-slate-100">
            검색 조건에 맞는 투자노트가 없습니다.
          </div>
        ) : (
          filtered.map((n) => {
            const tagList = String(n.tags || "")
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean);
            return (
              <article
                key={n.id}
                className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-[#2557D6]">
                      {n.category}
                    </span>
                    <span className="text-[11px] text-slate-400">{n.source}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => openEdit(n)}
                      className="text-slate-400 hover:text-[#2557D6] p-1"
                      title="수정"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(n.id)}
                      className="text-slate-300 hover:text-red-500 p-1"
                      title="삭제"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <h3 className="text-sm font-bold text-slate-900">{n.title}</h3>
                <p className="text-xs text-slate-600 mt-1.5 whitespace-pre-line leading-relaxed">
                  {n.content}
                </p>

                {n.source_url && (
                  <a
                    href={n.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#2557D6] hover:underline break-all"
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span>{n.source_url}</span>
                  </a>
                )}

                {tagList.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2.5">
                    {tagList.map((tg) => (
                      <button
                        key={tg}
                        onClick={() => setSearchQ(tg)}
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 hover:bg-blue-50 hover:text-[#2557D6]"
                      >
                        #{tg}
                      </button>
                    ))}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
