import React from 'react'
import { Play, Tv, Users, RefreshCw, Link, Monitor, ShieldCheck } from 'lucide-react'

/* =========================================================
   PLAYBEAT LIVE TV — HOMEPAGE SHOWCASE SECTION
   Premium dark-tech aesthetic (#1A2129 surfaces).
   Renders a curated preview of PlayBeat Live TV with a
   link to the full Live TV experience at /live-tv.
   No media is hosted here — this is a directory/entry point
   to the PlayBeat TV streaming experience.
   ========================================================= */

interface LiveTVSectionProps {
  onWatchNow: () => void
}

const FEATURED_CHANNELS = [
  { name: 'News World HD', genre: 'News', viewers: '12.4K', quality: 'HD' },
  { name: 'Sports Max Live', genre: 'Sports', viewers: '8.9K', quality: 'HD' },
  { name: 'Cinema Prime', genre: 'Movies', viewers: '5.2K', quality: '4K' },
  { name: 'Music Pulse', genre: 'Music', viewers: '3.1K', quality: 'HD' },
]

export const LiveTVSection: React.FC<LiveTVSectionProps> = ({ onWatchNow }) => {
  return (
    <section
      id="playbeat-live-tv"
      className="w-full py-12 bg-[#1A2129] border-y border-white/[0.06] relative overflow-hidden"
    >
      {/* Ambient glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[300px] bg-blue-500/10 blur-[100px] rounded-full -z-10" />
      <div className="absolute bottom-0 right-1/2 -translate-x-1/2 w-[500px] h-[250px] bg-amber-500/10 blur-[100px] rounded-full -z-10" />

      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 relative z-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 mb-8">
          <div>
            <div className="flex items-center gap-2.5 mb-3">
              <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center">
                <Play className="w-5 h-5 text-amber-400" />
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-[0.2em] text-amber-400/90">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                Live Streaming
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Live Streaming <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-400 to-blue-400">Global</span>
            </h2>
            <p className="text-sm text-slate-400 mt-2 max-w-xl">
              7,985+ free-to-air live channels from around the world — news,
              sports, cinema, music, kids and more. No account, no subscription,
              no ads. Stream directly in your browser through PlayBeat TV.
            </p>
          </div>

          <button
            onClick={onWatchNow}
            className="flex items-center gap-2 px-6 py-3 rounded-xl btn-gold-gradient text-slate-950 font-bold text-sm shadow-lg hover:shadow-amber-500/40 active:scale-95 transition-all shrink-0"
          >
            <Tv className="w-4 h-4" />
            Watch Global Channels
            <Link className="w-3.5 h-3.5 ml-1 transition-transform group-hover:translate-x-1" />
          </button>
        </div>

        {/* Featured channel preview grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
          {FEATURED_CHANNELS.map((ch) => (
            <div
              key={ch.name}
              className="group relative rounded-xl bg-[#0A122E] border border-slate-400/15 overflow-hidden hover:border-amber-500/40 transition-all cursor-pointer"
              onClick={onWatchNow}
            >
              <div className="aspect-video bg-[#060B1E] relative overflow-hidden">
                <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <div className="w-12 h-12 rounded-full bg-black/60 backdrop-blur-sm flex items-center justify-center text-amber-400 shadow-lg">
                    <Play className="w-5 h-5 ml-0.5" />
                  </div>
                </div>
                <div className="absolute top-2 left-2 flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-black/50 border border-white/10">
                  <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
                  <span className="text-[10px] font-bold text-green-400">LIVE</span>
                </div>
                <div className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-black/50 border border-white/10">
                  <span className="text-[10px] font-bold text-slate-200">{ch.quality}</span>
                </div>
              </div>
              <div className="px-3 py-3">
                <div className="flex items-center justify-between mb-1">
                  <h4 className="font-semibold text-sm text-white group-hover:text-amber-400 transition-colors line-clamp-1">
                    {ch.name}
                  </h4>
                  <span className="text-[10px] font-mono text-slate-500">{ch.viewers}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/10 text-blue-400 border border-blue-500/20">
                    {ch.genre}
                  </span>
                  <Tv className="w-3 h-3 text-slate-500" />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Live TV assurances */}
        <div className="mt-8 flex flex-wrap gap-4 md:gap-8 text-sm">
          {[
            { icon: ShieldCheck, label: 'No account required' },
            { icon: Users, label: '7,985+ channels' },
            { icon: RefreshCw, label: 'Auto stream fallback' },
            { icon: Monitor, label: '28 categories' },
          ].map((item, i) => (
            <div key={i} className="flex items-center gap-2">
              <item.icon className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-slate-300 font-medium">{item.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export default LiveTVSection
