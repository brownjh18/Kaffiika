import React, { useState } from 'react';
import {
  Calendar,
  MapPin,
  PlayCircle,
  Image as ImageIcon,
  BookOpen,
  X,
  Phone,
  ExternalLink,
  Mail,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  BlogPost,
  GalleryItem,
  KAFFIIKA_ASSETS,
  PageRoute,
} from '../data/kaffiikaData';
import { PageHeaderBanner } from '../components/PageHeaderBanner';
import { api } from '../lib/api';

interface MediaBlogPageProps {
  blogs: BlogPost[];
  gallery: GalleryItem[];
  onNavigate: (page: PageRoute) => void;
}

export const MediaBlogPage: React.FC<MediaBlogPageProps> = ({
  blogs,
  gallery,
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<'all' | 'blogs' | 'videos' | 'gallery'>(
    'all'
  );
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    title: string;
    description?: string;
    activity: string;
  } | null>(null);
  const [subscribeEmail, setSubscribeEmail] = useState('');
  const [subscribeBusy, setSubscribeBusy] = useState(false);
  const [subscribeStatus, setSubscribeStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subscribeEmail.trim()) {
      setSubscribeStatus({ type: 'error', message: 'Enter your email address to subscribe.' });
      return;
    }
    setSubscribeBusy(true);
    setSubscribeStatus(null);
    try {
      const r = await api.subscribeEmail({ email: subscribeEmail.trim() });
      setSubscribeStatus({ type: 'success', message: r?.message || 'Please check your inbox and click the confirmation link to subscribe.' });
      if (r?.ok || r?.alreadySubscribed) setSubscribeEmail('');
    } catch (err: any) {
      setSubscribeStatus({ type: 'error', message: err?.message || 'Could not subscribe right now. Please try again later.' });
    } finally {
      setSubscribeBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB]">
      <PageHeaderBanner
        title="Blogs, Educational Videos & Farm Gallery"
        subtitle="Stay updated with the latest Kaffiika Animal Feeds news, price updates and seasonal greetings, watch educational feeding videos, and explore our field photo gallery."
        currentPage="/media-gallery"
        badgeText="BLOGS • EDUCATIONAL VIDEOS • PHOTO GALLERY"
        onNavigate={onNavigate}
      />

      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-14">
        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2.5 bg-white p-3 rounded-2xl border border-sky-200 shadow-2xs">
          {[
            { id: 'all', label: 'All Media & News', icon: BookOpen },
            { id: 'blogs', label: `News & Blogs (${blogs.length})`, icon: Calendar },
            {
              id: 'videos',
              label: `Educational Videos (${KAFFIIKA_ASSETS.educationalVideos.length})`,
              icon: PlayCircle,
            },
            {
              id: 'gallery',
              label: `Photo Gallery (${gallery.length})`,
              icon: ImageIcon,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#065AA7] text-white shadow-xs'
                    : 'bg-[#F4F7FB] text-[#0A1E3C] hover:bg-[#E6EFF8]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* ==================== BLOGS & FARMER TRAININGS ==================== */}
        {(activeTab === 'all' || activeTab === 'blogs') && (
          <section className="space-y-6">
            <div>
              <span className="text-xs font-mono-tech uppercase tracking-wider text-[#065AA7] font-bold">
                OFFICIAL KAFFIIKA NEWS & BLOGS
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0A1E3C]">
                Latest News, Price Updates & Seasonal Greetings
              </h2>
            </div>

            <div className="bg-white rounded-2xl border border-sky-200 p-5 sm:p-6 shadow-xs">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div className="max-w-2xl">
                  <div className="flex items-center gap-2 text-[#065AA7] font-bold text-sm sm:text-base">
                    <Mail className="w-4 h-4 shrink-0" />
                    <span>Get Kaffiika Updates by Email</span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed">
                    Subscribe to receive product updates, price changes, new blog posts, seasonal greetings and order news from Kaffiika Animal Feeds.
                  </p>
                </div>
                <form onSubmit={handleSubscribe} className="flex flex-col sm:flex-row gap-2 w-full lg:w-auto lg:min-w-[380px]">
                  <input
                    type="email"
                    required
                    value={subscribeEmail}
                    onChange={(e) => setSubscribeEmail(e.target.value)}
                    placeholder="Enter your email address"
                    aria-label="Email address for updates"
                    className="flex-1 px-4 py-2.5 rounded-xl border border-sky-200 bg-[#F4F7FB] text-sm focus:outline-none focus:ring-2 focus:ring-[#065AA7]/30"
                  />
                  <button
                    type="submit"
                    disabled={subscribeBusy}
                    className="px-4 py-2.5 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    {subscribeBusy ? 'Subscribing...' : 'Subscribe'}
                  </button>
                </form>
              </div>
              {subscribeStatus && (
                <div className={`mt-4 flex items-start gap-2 text-xs rounded-xl p-3 border ${subscribeStatus.type === 'success' ? 'bg-green-50 border-green-200 text-green-800' : 'bg-red-50 border-red-200 text-red-700'}`}>
                  {subscribeStatus.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
                  <span>{subscribeStatus.message}</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {blogs.map((post) => (
                <article
                  key={post.id}
                  className="bg-white rounded-2xl border border-sky-200 overflow-hidden shadow-xs flex flex-col justify-between"
                >
                  <div>
                    <div className="h-56 bg-[#E6EFF8] relative overflow-hidden">
                      <img
                        src={post.imageUrl}
                        alt={post.title}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-3 left-3 px-2.5 py-1 rounded bg-[#065AA7] text-white font-mono-tech text-xs font-bold">
                        {post.category}
                      </span>
                    </div>
                    {post.videoUrl && (
                      <div className="px-6 pt-4">
                        <video controls src={post.videoUrl} className="w-full rounded-xl max-h-64 bg-black" />
                      </div>
                    )}

                    <div className="p-6">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono-tech mb-2">
                        <Calendar className="w-3.5 h-3.5 text-[#065AA7]" />
                        <span>{post.date}</span>
                        <span>•</span>
                        <span>Posted By: {post.author}</span>
                      </div>

                      <h3 className="text-xl font-bold text-[#0A1E3C] mb-2">
                        {post.title}
                      </h3>

                      {post.location && (
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[#065AA7] bg-[#E6EFF8] px-3 py-1.5 rounded-lg mb-3">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span>{post.location}</span>
                        </div>
                      )}

                      <div className="space-y-2 text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {post.content.map((para, idx) => (
                          <p key={idx}>{para}</p>
                        ))}
                      </div>
                      {post.linkUrl && (
                        <a
                          href={post.linkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-4 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{post.linkLabel || 'Learn more'}</span>
                        </a>
                      )}
                    </div>
                  </div>

                  {post.contacts && (
                    <div className="px-6 pb-5 pt-3 border-t border-sky-100">
                      <div className="text-xs font-bold text-[#0A1E3C] mb-1.5">
                        For More Info:
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {post.contacts.map((c) => (
                          <a
                            key={c}
                            href={`tel:${c.replace(/\s+/g, '')}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#F4F7FB] hover:bg-[#065AA7] hover:text-white text-[#065AA7] font-mono-tech text-xs font-bold border border-sky-200 transition-colors"
                          >
                            <Phone className="w-3 h-3" />
                            <span>{c}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>
        )}

        {/* ==================== EDUCATIONAL VIDEOS ==================== */}
        {(activeTab === 'all' || activeTab === 'videos') && (
          <section className="space-y-6 pt-4">
            <div>
              <span className="text-xs font-mono-tech uppercase tracking-wider text-[#065AA7] font-bold">
                EDUCATIONAL VIDEOS • KAFFIIKAFEEDS.COM
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0A1E3C]">
                Educational Livestock & Feed Formulation Videos
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {KAFFIIKA_ASSETS.educationalVideos.map((vid) => (
                <div
                  key={vid.id}
                  className="bg-white rounded-2xl border border-sky-200 overflow-hidden shadow-xs"
                >
                  <div className="aspect-video w-full bg-[#061A36]">
                    <iframe
                      src={vid.embedUrl}
                      title={vid.title}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                  <div className="p-6">
                    <span className="text-xs font-mono-tech font-bold px-2.5 py-1 rounded bg-[#E6EFF8] text-[#065AA7]">
                      {vid.category}
                    </span>
                    <h3 className="text-lg font-bold text-[#0A1E3C] mt-2">
                      {vid.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                      {vid.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ==================== PHOTO GALLERY ==================== */}
        {(activeTab === 'all' || activeTab === 'gallery') && (
          <section className="space-y-6 pt-4">
            <div>
              <span className="text-xs font-mono-tech uppercase tracking-wider text-[#065AA7] font-bold">
                OFFICIAL FIELD & BRANCH GALLERY
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0A1E3C]">
                Kaffiika Animal Feeds Photo Gallery
              </h2>
            </div>

            {gallery.length === 0 ? (
              <div className="bg-white rounded-2xl border border-sky-200 p-10 text-center text-sm text-slate-500">
                No gallery photos have been published yet. Please check back soon.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
                {gallery.map((img) => {
                  const activity = img.activity || img.category || 'Gallery';
                  return (
                    <div
                      key={img.id}
                      onClick={() =>
                        setLightboxImage({
                          url: img.url,
                          title: img.title,
                          description: img.description,
                          activity,
                        })
                      }
                      className="group relative h-64 rounded-2xl overflow-hidden border border-sky-200 bg-white shadow-xs cursor-pointer"
                    >
                      <img
                        src={img.url}
                        alt={img.title}
                        className="w-full h-full object-cover group-hover:scale-108 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#061A36]/95 via-[#061A36]/25 to-transparent opacity-95 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-4">
                        <span className="self-start text-[10px] font-mono-tech uppercase text-[#061A36] bg-[#F59E0B] px-2 py-0.5 rounded font-bold">
                          {activity}
                        </span>
                        <h4 className="text-sm font-bold text-white leading-snug mt-1.5">
                          {img.title}
                        </h4>
                        {img.description && (
                          <p className="text-[11px] text-sky-100 leading-snug mt-1 line-clamp-2">
                            {img.description}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-[#061A36]/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="max-w-3xl w-full bg-white rounded-2xl overflow-hidden border border-sky-200 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#061A36] text-white flex items-center justify-between gap-3">
              <div>
                <span className="text-xs font-mono-tech text-[#F59E0B] uppercase font-bold">
                  {lightboxImage.activity}
                </span>
                <h4 className="text-sm font-bold text-white">
                  {lightboxImage.title}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.title}
              className="w-full max-h-[65vh] object-contain bg-black"
            />
            {lightboxImage.description && (
              <div className="px-5 py-4 border-t border-sky-100 bg-white">
                <div className="text-[10px] font-mono-tech font-bold uppercase tracking-wider text-[#065AA7] mb-1">
                  Activity: {lightboxImage.activity}
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {lightboxImage.description}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
