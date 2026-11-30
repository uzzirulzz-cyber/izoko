import React, { useEffect, useState } from 'react'
import { Tv, Search, Filter, Play, ArrowRight, ExternalLink, Users, ShieldCheck } from 'lucide-react'

/* =========================================================
   PLAYBEAT LIVE TV — FULL PAGE
   Dedicated route: /live-tv
   Integrates the PlayBeat TV live streaming experience
   into PlayBeat.digital. Renders a premium TV-style browser
   with category browsing, search, and a curated hero rail.
   ========================================================= */

interface Channel {
  id: string
  name: string
  category: string
  country?: string
  quality?: string
  viewers?: string
  logo?: string
  url?: string
}

const CATEGORIES = [
  { id: 'all', label: 'All Channels' },
  { id: 'news', label: 'News' },
  { id: 'sports', label: 'Sports' },
  { id: 'movies', label: 'Movies & Cinema' },
  { id: 'music', label: 'Music' },
  { id: 'entertainment', label: 'Entertainment' },
  { id: 'kids', label: 'Kids & Family' },
  { id: 'documentary', label: 'Documentary & Science' },
]

const MOCK_CHANNELS: Channel[] = [
  { id: 'ch-1', name: 'BBC World News', category: 'news', country: 'UK', quality: 'HD', viewers: '12.4K' },
  { id: 'ch-2', name: 'ESPN Live', category: 'sports', country: 'US', quality: 'HD', viewers: '8.9K' },
  { id: 'ch-3', name: 'Cinema Prime', category: 'movies', country: 'US', quality: '4K', viewers: '5.2K' },
  { id: 'ch-4', name: 'Music Pulse', category: 'music', country: 'Global', quality: 'HD', viewers: '3.1K' },
  { id: 'ch-5', name: 'Cartoon Network', category: 'kids', country: 'US', quality: 'HD', viewers: '2.8K' },
  { id: 'ch-6', name: 'Discovery HD', category: 'documentary', country: 'US', quality: 'HD', viewers: '1.9K' },
  { id: 'ch-7', name: 'Sky Sports', category: 'sports', country: 'UK', quality: 'HD', viewers: '7.3K' },
  { id: 'ch-8', name: 'Netflix Spotlight', category: 'entertainment', country: 'Global', quality: '4K', viewers: '4.1K' },
  { id: 'ch-9', name: 'Al Jazeera', category: 'news', country: 'Qatar', quality: 'HD', viewers: '6.7K' },
  { id: 'ch-10', name: 'NBA TV', category: 'sports', country: 'US', quality: 'HD', viewers: '3.4K' },
  { id: 'ch-11', name: 'Spotify Live', category: 'music', country: 'Global', quality: 'HD', viewers: '2.2K' },
  { id: 'ch-12', name: 'National Geographic', category: 'documentary', country: 'US', quality: 'HD', viewers: '2.5K' },
]

export const LiveTVPage: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('all')
  const [nowPlaying, setNowPlaying] = useState<string | null>(null)

  const filteredChannels = MOCK_CHANNELS.filter((ch) => {
    const matchesSearch = ch.name.toLowerCase().includes(searchQuery.toLowerCase())
    const matchesCat = selectedCategory === 'all' || ch.category === selectedCategory
    return matchesSearch && matchesCat
  })

  const handleWatch = (channel: Channel) => {
    setNowPlaying(channel.id)
    // In production this opens the hls.js player with the channel's stream URL
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="min-h-screen bg-[var(--pb-canvas)] text-[#F5F7FA] font-sans flex flex-col">
      {/* Header */}
      <header className="border-b border-white/[0.06] bg-[var(--pb-deep)]/80 backdrop-blur sticky top-0 z-40">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => window.history.back()}>
            <ArrowRight className="w-5 h-5 rotate-180 text-slate-400" />
            <span className="font-bold text-sm text-slate-300">Back to Store</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-[10px] font-bold text-amber-400">
              LIVE
            </span>
            <h1 className="font-bold text-lg text-white tracking-tight">PlayBeat Live TV</h1>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--pb-card)] border border-slate-400/15 text-xs font-medium text-slate-300">
              <Users className="w-3 h-3 text-slate-500" />
              <span>7,985+ channels live</span>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 py-8 space-y-8">
        {/* Hero / Featured Rail */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-extrabold text-white tracking-tight">Now Featured</h2>
              <p className="text-sm text-slate-400">Curated live channels streaming right now</p>
            </div>
            <button
              className="flex items-center gap-2 px-4 py-2 rounded-xl border border-blue-500/30 bg-blue-500/5 text-blue-300 text-xs font-semibold hover:bg-blue-500/10 hover:border-blue-500/50 transition-all"
              onClick={() => handleWatch(MOCK_CHANNELS[0])}
            >
              <Play className="w-4 h-4" />
              Watch Featured
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {MOCK_CHANNELS.slice(0, 6).map((ch) => (
              <div
                key={ch.id}
                className="group rounded-xl bg-[var(--pb-card)] border border-slate-400/15 overflow-hidden hover:border-amber-500/40 transition-all cursor-pointer"
                onClick={() => handleWatch(ch)}
              >
                <div className="aspect-video bg-[var(--pb-surface)] relative overflow-hidden">
                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="w-12 h-12 rounded-full bg-black/60 backdrop-blur-sm flex items-center justify-center text-amber-400 shadow-lg">
                      <Play className="w-5 h-5 ml-0.5" />
                    </div>
                  </div>
                  <div className="absolute top-2 left-2 flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/50 border border-white/10">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                    <span className="text-[10px] font-bold text-green-400">LIVE</span>
                  </div>
                  <div className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-black/50 border border-white/10">
                    <span className="text-[10px] font-bold text-slate-200">{ch.quality}</span>
                  </div>
                </div>
                <div className="px-3 py-3">
                  <h4 className="font-semibold text-sm text-white line-clamp-1 group-hover:text-amber-400 transition-colors">
                    {ch.name}
                  </h4>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/10 text-blue-400 border border-blue-500/20">
                      {ch.category}
                    </span>
                    <span className="text-[10px] text-slate-500">{ch.viewers}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Category Browser */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-xl font-extrabold text-white tracking-tight">Browse by Category</h2>
            <p className="text-sm text-slate-400">28 categories covering every genre</p>
          </div>

          <div className="flex flex-wrap gap-3">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-5 py-2.5 rounded-xl text-sm font-medium transition-all border ${
                  selectedCategory === cat.id
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.2)]'
                    : 'bg-[var(--pb-card)] border-slate-400/15 text-slate-400 hover:border-slate-400/30 hover:text-slate-200'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </section>

        {/* Channel Grid */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Tv className="w-5 h-5 text-slate-400 shrink-0" />
              <h2 className="text-xl font-extrabold text-white tracking-tight">
                {selectedCategory === 'all' ? 'All Channels' : CATEGORIES.find(c => c.id === selectedCategory)?.label}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Search channels…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="px-4 py-2 rounded-xl bg-[var(--pb-card)] border border-slate-400/15 text-sm text-white placeholder-slate-500 focus:border-blue-500/50 focus:outline-none transition-all w-full sm:w-64"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-4">
            {filteredChannels.length === 0 ? (
              <div className="col-span-full py-20 text-center rounded-2xl bg-[var(--pb-card)] border border-slate-400/10">
                <ShieldCheck className="w-12 h-12 text-slate-600 mx-auto mb-4" />
                <h3 className="text-lg font-bold text-white mb-2">No channels found</h3>
                <p className="text-sm text-slate-400">Try adjusting your search or category filter</p>
              </div>
            ) : (
              filteredChannels.map((ch) => (
                <div
                  key={ch.id}
                  className="group rounded-xl bg-[var(--pb-card)] border border-slate-400/15 overflow-hidden hover:border-amber-500/40 transition-all cursor-pointer"
                  onClick={() => handleWatch(ch)}
                >
                  <div className="aspect-video bg-[var(--pb-surface)] relative overflow-hidden">
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <div className="w-10 h-10 rounded-full bg-black/60 backdrop-blur-sm flex items-center justify-center text-amber-400 shadow-lg">
                        <Play className="w-4 h-4 ml-0.5" />
                      </div>
                    </div>
                    <div className="absolute top-2 left-2 flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/50 border border-white/10">
                      <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                      <span className="text-[10px] font-bold text-green-400">LIVE</span>
                    </div>
                  </div>
                  <div className="px-3 py-2.5">
                    <h4 className="font-semibold text-sm text-white line-clamp-1 group-hover:text-amber-400 transition-colors">
                      {ch.name}
                    </h4>
                    <div className="flex items-center gap-1.5 mt-1.5">
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-500/10 text-blue-400 border border-blue-500/20">
                        {ch.category}
                      </span>
                      <span className="text-[10px] text-slate-500">{ch.quality}</span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Now Playing Bar (sticky bottom) */}
        {nowPlaying && (
          <div className="fixed bottom-0 left-0 right-20 sm:right-0 bg-[var(--pb-card)] border-t border-white/[0.08] backdrop-blur-md z-50 flex items-center gap-4 px-6 py-4 shadow-[0_-20px_40px_-10px_rgba(0,0,0,0.8)]">
            <div className="w-12 h-12 rounded-lg bg-[var(--pb-surface)] border border-slate-400/20 flex items-center justify-center overflow-hidden">
              <Play className="w-5 h-5 text-amber-400 ml-0.5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 mb-1">
                <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                <span className="text-xs font-bold text-green-400">LIVE NOW</span>
              </div>
              <div className="flex items-center gap-2">
                <h4 className="font-semibold text-sm text-white line-clamp-1">
                  {MOCK_CHANNELS.find((c) => c.id === nowPlaying)?.name || 'Live Channel'}
                </h4>
                <ExternalLink className="w-3 h-3 text-slate-500 hover:text-white transition-colors" />
              </div>
            </div>
            <button
              className="px-5 py-2 rounded-xl btn-gold-gradient text-slate-950 text-xs font-bold shadow-lg hover:shadow-amber-500/40 transition-all"
              onClick={() => setNowPlaying(null)}
            >
              Open Player
            </button>
          </div>
        )}
      </main>
    </div>
  )
}

export default LiveTVPage
