"use client";

import { useSearchParams, useRouter } from "next/navigation";
import { useState, useRef, useEffect } from "react";
import { api } from "@/libs/api";
import { Card } from "@/components/ui/Card";
import Link from "next/link";

interface AudioAnalysisResult {
  audio_score: number;
  embedding: number[];
  status: string;
}

interface VideoAnalysisResult {
  filename: string;
  analysis: {
    video_score: number;
    frame_heatmap_path: string;
    frames_evaluated: number;
    frame_scores: number[];
  };
}

interface LinkAnalysisResult {
  domain: string;
  ip: string;
  risk_score: number;
  ssl_issuer: string;
  whois?: any;
  geoip?: any;
}

interface MetadataAnalysisResult {
  ffprobe?: any;
  sha256?: string;
  image_score?: number;
  status?: string;
  filename?: string;
}

export default function AnalyzePage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const type = searchParams.get("type");

  const [file, setFile] = useState<File | null>(null);
  const [linkUrl, setLinkUrl] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Only trigger analyze on Enter if not focusing file input or label
  useEffect(() => {
    function handleEnter(e: KeyboardEvent) {
      if (e.key === "Enter") {
        const active = document.activeElement;
        // Prevent triggering analyze if file input or label is focused
        if (
          !(
            (active && active instanceof HTMLInputElement && active.type === "file") ||
            (active && active.tagName === "LABEL")
          )
        ) {
          handleAnalyze();
        }
      }
    }
    window.addEventListener("keydown", handleEnter);
    return () => window.removeEventListener("keydown", handleEnter);
    // eslint-disable-next-line
  }, [file, linkUrl, type]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      setFile(e.target.files[0]);
      setError("");
    }
  };

  const handleAnalyze = async () => {
    if (type === "link") {
      if (!linkUrl.trim()) {
        setError("Please enter a URL first.");
        return;
      }
      try {
        new URL(linkUrl.startsWith("http") ? linkUrl : `http://${linkUrl}`);
      } catch {
        setError("Invalid URL format.");
        return;
      }
    } else {
      if (!file) {
        setError("Please select a file first.");
        return;
      }
      if (file.size > 50 * 1024 * 1024) {
        setError("File is too large (max 50MB).");
        return;
      }
    }

    setLoading(true);
    setError("");
    setResult(null);

    try {
      let response: any;

      if (type === "audio") {
        response = await api.uploadAudio<AudioAnalysisResult>(file!);
      } else if (type === "video") {
        response = await api.uploadVideo<VideoAnalysisResult>(file!);
      } else if (type === "image") {
        response = await api.extractMetadata<MetadataAnalysisResult>(file!);
      } else if (type === "link") {
        response = await api.analyzeOsint<LinkAnalysisResult>(linkUrl);
      } else {
        setError("Invalid media type.");
        setLoading(false);
        return;
      }

      if (!response) {
        setError("Invalid response from server.");
        setResult(null);
        return;
      }

      if (typeof response === "object" && response !== null && "error" in response) {
        const dbg = (response as any).debug ? ` — debug: ${JSON.stringify((response as any).debug)}` : "";
        setError(`API Error: ${(response as any).error}${dbg}`);
        setResult(null);
        return;
      }

      setResult(response);
      setError("");
    } catch (err: any) {
      let errorMsg = "An error occurred while contacting the API.";
      if (err instanceof TypeError) {
        if (err.message === "Failed to fetch") {
          errorMsg = `Network Error: Cannot reach ${process.env.NEXT_PUBLIC_API_BASE_URL}`;
        } else {
          errorMsg = `TypeError: ${err.message}`;
        }
      } else if (err && typeof err === "object" && "error" in err) {
        errorMsg = String(err.error);
        if (err.debug) errorMsg += ` — debug: ${JSON.stringify(err.debug)}`;
      } else if (err && err.message) {
        errorMsg = err.message;
      } else {
        errorMsg = String(err);
      }
      setError(errorMsg);
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  const getFileAccept = () => {
    if (type === "audio") return "audio/*";
    if (type === "video") return "video/*";
    if (type === "image") return "image/*";
    return "*/*";
  };

  const getApiUrl = () => {
    const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
    if (type === "audio") return `${baseUrl}/audio`;
    if (type === "video") return `${baseUrl}/upload`;
    if (type === "image") return `${baseUrl}/metadata`;
    if (type === "link") return `${baseUrl}/osint`;
    return baseUrl;
  };

  const getFileSize = (bytes: number) => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + " " + sizes[i];
  };

  // Universal Heatmap UI for all categories
  const renderHeatmap = (scores: number[] = [], label = "Score Heatmap") => {
    if (!scores.length) return null;
    return (
      <div className="mt-6">
        <h4 className="text-blue-200 font-semibold mb-2">{label}</h4>
        <div className="flex items-end gap-[1px] bg-[#0b1220] p-3 rounded-lg overflow-x-auto">
          {scores.map((score, idx) => (
            <div
              key={idx}
              title={`${label} ${idx + 1}: ${(score * 100).toFixed(1)}%`}
              className="rounded"
              style={{
                width: 8,
                height: `${32 + score * 48}px`,
                background: `linear-gradient(180deg, ${
                  score > 0.7
                    ? "#ef4444"
                    : score > 0.4
                    ? "#f59e42"
                    : "#22d3ee"
                } 80%, #0b1220 100%)`,
                transition: "height 0.2s",
              }}
            ></div>
          ))}
        </div>
        <div className="flex justify-between text-xs text-blue-300 mt-1">
          <span>0%</span>
          <span>Fake</span>
          <span>100%</span>
        </div>
      </div>
    );
  };

  const renderResult = () => {
    if (type === "audio" && result) {
      const audioResult = result as AudioAnalysisResult;
      const isFake = audioResult.audio_score > 0.5;
      // For demo: create a fake heatmap from embedding if available
      const scores = Array.isArray(audioResult.embedding) && audioResult.embedding.length > 0
        ? audioResult.embedding.slice(0, 64).map((v: number) => Math.abs(v % 1))
        : [audioResult.audio_score];

      return (
        <Card className="p-6 border border-[#1e2a3a] rounded-lg bg-[#141c2c] space-y-6">
          <h3 className="text-blue-100 font-semibold text-lg">Audio Analysis Result</h3>
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-[#0b1220] p-4 rounded-lg">
              <p className="text-blue-300 text-sm">Audio Score</p>
              <p className="text-2xl font-bold text-blue-100 mt-2">
                {(audioResult.audio_score * 100).toFixed(2)}%
              </p>
              <p className="text-blue-300 text-xs mt-1">detection score</p>
            </div>
            <div className={`p-4 rounded-lg ${isFake ? "bg-red-900/30 border border-red-500" : "bg-green-900/30 border border-green-500"}`}>
              <p className="text-blue-300 text-sm">Status</p>
              <p className={`text-2xl font-bold mt-2 ${isFake ? "text-red-400" : "text-green-400"}`}>
                {isFake ? "Likely Fake" : "Authentic"}
              </p>
            </div>
          </div>
          <div className="bg-[#0b1220] p-4 rounded-lg">
            <p className="text-blue-300 text-sm mb-3">Analysis Summary</p>
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-blue-300 text-xs">Detection Confidence:</span>
                <div className="w-48 bg-[#0b1220] rounded-full h-2 border border-[#1e2a3a]">
                  <div
                    className={`h-full rounded-full transition-all ${isFake ? "bg-red-500" : "bg-green-500"}`}
                    style={{ width: `${audioResult.audio_score * 100}%` }}
                  ></div>
                </div>
              </div>
            </div>
          </div>
          {renderHeatmap(scores, "Audio Embedding Heatmap")}
        </Card>
      );
    } else if (type === "video" && result) {
      const videoResult = result as VideoAnalysisResult;
      const videoScore = videoResult.analysis?.video_score || 0;
      const isFake = videoScore > 0.5;
      const frameScores = videoResult.analysis?.frame_scores || [];

      return (
        <Card className="p-6 border border-[#1e2a3a] rounded-lg bg-[#141c2c] space-y-6">
          <h3 className="text-blue-100 font-semibold text-lg">Video Analysis Result</h3>
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-[#0b1220] p-4 rounded-lg">
              <p className="text-blue-300 text-sm">Video Score</p>
              <p className="text-2xl font-bold text-blue-100 mt-2">
                {(videoScore * 100).toFixed(2)}%
              </p>
              <p className="text-blue-300 text-xs mt-1">detection score</p>
            </div>
            <div className={`p-4 rounded-lg ${isFake ? "bg-red-900/30 border border-red-500" : "bg-green-900/30 border border-green-500"}`}>
              <p className="text-blue-300 text-sm">Status</p>
              <p className={`text-2xl font-bold mt-2 ${isFake ? "text-red-400" : "text-green-400"}`}>
                {isFake ? "Likely Fake" : "Authentic"}
              </p>
            </div>
          </div>
          <div className="bg-[#0b1220] p-4 rounded-lg">
            <p className="text-blue-300 text-sm mb-2">Filename</p>
            <p className="text-blue-100 text-sm">{videoResult.filename}</p>
          </div>
          <div className="bg-[#0b1220] p-4 rounded-lg">
            <p className="text-blue-300 text-sm mb-3">Analysis Details</p>
            <div className="space-y-3">
              <div>
                <p className="text-blue-300 text-xs">Frames Evaluated: {videoResult.analysis?.frames_evaluated || 0}</p>
              </div>
              <div>
                <span className="text-blue-300 text-xs">Detection Confidence:</span>
                <div className="w-full bg-[#0b1220] rounded-full h-2 border border-[#1e2a3a] mt-2">
                  <div
                    className={`h-full rounded-full transition-all ${isFake ? "bg-red-500" : "bg-green-500"}`}
                    style={{ width: `${videoScore * 100}%` }}
                  ></div>
                </div>
              </div>
            </div>
          </div>
          {renderHeatmap(frameScores, "Frame Heatmap")}
        </Card>
      );
    } else if (type === "image" && result) {
      const metadataResult = result as MetadataAnalysisResult;
      const imageScore = typeof metadataResult.image_score === "number" ? metadataResult.image_score : undefined;
      const isFake = imageScore !== undefined ? imageScore > 0.5 : false;
      const statusLabel = imageScore !== undefined ? (isFake ? "Likely Fake" : "Authentic") : "N/A";
      // For demo: create a fake heatmap from sha256 if available
      const scores =
        typeof metadataResult.sha256 === "string"
          ? metadataResult.sha256
              .split("")
              .map((c) => (parseInt(c, 16) % 10) / 10)
              .slice(0, 64)
          : [imageScore ?? 0];

      return (
        <Card className="p-6 border border-[#1e2a3a] rounded-lg bg-[#141c2c] space-y-6">
          <h3 className="text-blue-100 font-semibold text-lg">Image Metadata Extraction Result</h3>
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-[#0b1220] p-4 rounded-lg">
              <p className="text-blue-300 text-sm">Image Score</p>
              <p className="text-2xl font-bold text-blue-100 mt-2">
                {imageScore !== undefined ? `${(imageScore * 100).toFixed(2)}%` : "—"}
              </p>
              <p className="text-blue-300 text-xs mt-1">detection score</p>
            </div>
            <div className={`p-4 rounded-lg ${imageScore !== undefined ? (isFake ? "bg-red-900/30 border border-red-500" : "bg-green-900/30 border border-green-500") : "bg-[#0b1220]"}`}>
              <p className="text-blue-300 text-sm">Status</p>
              <p className={`text-2xl font-bold mt-2 ${imageScore !== undefined ? (isFake ? "text-red-400" : "text-green-400") : "text-blue-100"}`}>
                {statusLabel}
              </p>
            </div>
          </div>
          <div className="bg-[#0b1220] p-4 rounded-lg">
            <p className="text-blue-300 text-sm mb-2">SHA256 Hash</p>
            <p className="text-green-400 text-xs break-all font-mono">{metadataResult.sha256 || "N/A"}</p>
          </div>
          {renderHeatmap(scores, "Image Hash Heatmap")}
        </Card>
      );
    } else if (type === "link" && result) {
      const linkResult = result as LinkAnalysisResult;
      const riskScore = linkResult.risk_score || 0;
      const isRisky = riskScore > 0.5;
      // For demo: create a fake heatmap from domain string
      const scores =
        typeof linkResult.domain === "string"
          ? linkResult.domain
              .split("")
              .map((c) => (c.charCodeAt(0) % 10) / 10)
              .slice(0, 64)
          : [riskScore];

      return (
        <Card className="p-6 border border-[#1e2a3a] rounded-lg bg-[#141c2c] space-y-6">
          <h3 className="text-blue-100 font-semibold text-lg">Domain/URL Analysis Result</h3>
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-[#0b1220] p-4 rounded-lg">
              <p className="text-blue-300 text-sm">Domain</p>
              <p className="text-lg font-bold text-blue-100 mt-2 break-all">
                {linkResult.domain}
              </p>
            </div>
            <div className={`p-4 rounded-lg ${isRisky ? "bg-red-900/30 border border-red-500" : "bg-green-900/30 border border-green-500"}`}>
              <p className="text-blue-300 text-sm">Risk Level</p>
              <p className={`text-2xl font-bold mt-2 ${isRisky ? "text-red-400" : "text-green-400"}`}>
                {isRisky ? "⚠️ Risky" : "✅ Safe"}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-[#0b1220] p-4 rounded-lg">
              <p className="text-blue-300 text-sm">IP Address</p>
              <p className="text-lg font-bold text-blue-100 mt-2">{linkResult.ip}</p>
            </div>
            <div className="bg-[#0b1220] p-4 rounded-lg">
              <p className="text-blue-300 text-sm">Risk Score</p>
              <p className="text-2xl font-bold text-blue-100 mt-2">
                {(riskScore * 100).toFixed(2)}%
              </p>
            </div>
          </div>
          <div className="bg-[#0b1220] p-4 rounded-lg">
            <p className="text-blue-300 text-sm mb-2">SSL Issuer</p>
            <p className="text-blue-100 text-sm">{linkResult.ssl_issuer || "N/A"}</p>
          </div>
          <div className="bg-[#0b1220] p-4 rounded-lg">
            <p className="text-blue-300 text-sm mb-3">Risk Assessment</p>
            <div className="w-full bg-[#0b1220] rounded-full h-2 border border-[#1e2a3a]">
              <div
                className={`h-full rounded-full transition-all ${isRisky ? "bg-red-500" : "bg-green-500"}`}
                style={{ width: `${riskScore * 100}%` }}
              ></div>
            </div>
          </div>
          {renderHeatmap(scores, "Domain Hash Heatmap")}
        </Card>
      );
    }
    return null;
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0a0e27] via-[#1a1a3e] to-[#0f1419] p-8">
      <div className="max-w-6xl mx-auto">
        {/* Back Button & Header */}
        <div className="mb-8 flex items-center justify-between">
          <button
            onClick={() => router.push("/features")}
            className="flex items-center gap-2 text-blue-400 hover:text-blue-300 text-sm transition px-3 py-2 rounded-lg bg-blue-900/30 border border-blue-700/30"
          >
            <span>←</span>
            <span>Back to Features</span>
          </button>
          <h1 className="text-3xl font-bold text-blue-100">Analyze {type?.toUpperCase()}</h1>
          <div className="w-20"></div>
        </div>

        {/* Main Card */}
        <div className="bg-[#141c2c] border border-[#1e2a3a] rounded-2xl p-12 space-y-8">
          {/* API Info */}
          <div className="bg-[#0b1220] border border-[#1e2a3a] rounded-xl p-4 flex items-center gap-3">
            <span className="text-blue-400 text-sm">📎</span>
            <div>
              <p className="text-blue-300 text-xs">API</p>
              <p className="text-blue-100 text-sm font-mono">{getApiUrl()}</p>
            </div>
          </div>

          {/* Upload Section Header */}
          <div>
            <h2 className="text-xl font-bold text-blue-100 mb-4">Upload {type?.toUpperCase()}</h2>
            {type === "link" ? (
              <div className="space-y-4">
                <input
                  type="url"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="Enter URL to analyze..."
                  className="w-full px-4 py-3 bg-[#0b1220] border border-[#1e2a3a] rounded-lg text-blue-100 placeholder-blue-400 focus:outline-none focus:border-blue-500 transition"
                  onKeyDown={e => { if (e.key === "Enter") handleAnalyze(); }}
                />
                <button
                  onClick={handleAnalyze}
                  disabled={loading}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 text-white font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  <span>🔍</span>
                  {loading ? "Analyzing..." : "Analyze"}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {/* File Upload Area */}
                <div className="border-2 border-dashed border-[#1e2a3a] rounded-xl p-8 text-center hover:border-blue-500/50 transition flex flex-col items-center">
                  <input
                    type="file"
                    onChange={handleFileChange}
                    accept={getFileAccept()}
                    className="hidden"
                    id="file-input"
                    ref={fileInputRef}
                  />
                  <button
                    type="button"
                    className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg transition"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Choose File
                  </button>
                  <span className="text-blue-300 mt-3">{file ? file.name : "No file chosen"}</span>
                </div>
                {/* File Info */}
                {file && (
                  <p className="text-blue-300 text-sm">
                    <span className="text-green-400">✓ Selected:</span> {file.name} ({getFileSize(file.size)})
                  </p>
                )}
                {/* Analyze Button */}
                <button
                  onClick={handleAnalyze}
                  disabled={loading || !file}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 text-white font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  <span>🔍</span>
                  {loading ? "Analyzing..." : "Analyze"}
                </button>
              </div>
            )}
          </div>

          {/* Error Message */}
          {error && (
            <div className="bg-red-900/20 border border-red-500 text-red-300 p-4 rounded-lg text-sm">
              ⚠️ {error}
            </div>
          )}

          {/* Results */}
          {result && renderResult()}
        </div>
      </div>
    </div>
  );
}