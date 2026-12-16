import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  MapPin,
  FileText,
  Plus,
  Trash2,
  Edit3,
  CheckCircle2,
  RotateCcw,
  Lock,
  LogOut,
  Search,
  TrendingUp,
  Building2,
  AlertTriangle,
  ExternalLink,
  Save,
  X,
  Settings,
  Upload,
  User,
  Users,
  Mail,
  Phone,
  Eye,
  Image as ImageIcon,
  Menu,
  ChevronDown,
  Download,
  MessageCircle,
} from 'lucide-react';
import {
  Product,
  Branch,
  BlogPost,
  GalleryItem,
  CustomerOrder,
  FeedCategory,
  PageRoute,
  TeamMember,
  COMPANY_INFO,
  KAFFIIKA_ASSETS,
} from '../data/kaffiikaData';
import { api, type ApiUser } from '../lib/api';
import { generateOrdersReportPdf, generateLogsReportPdf, generatePipelineReportPdf, generateOrderReportPdf, downloadPdf, shareOrSendPdf } from '../lib/reportPdf';

interface AdminPageProps {
  currentUser: ApiUser | null;
  products: Product[];
  branches: Branch[];
  blogs: BlogPost[];
  gallery: GalleryItem[];
  orders: CustomerOrder[];
  team: TeamMember[];
  onUpdateProduct: (updated: Product) => void;
  onAddProduct: (newProd: Product) => void;
  onDeleteProduct: (id: number) => void;
  onUpdateOrderStatus: (
    orderId: string,
    status: CustomerOrder['status']
  ) => void;
  onDeleteOrder: (orderId: string) => void;
  onUpdateBranch: (updated: Branch) => void;
  onAddBranch: (newBranch: Branch) => void;
  onDeleteBranch: (branchId: string) => void;
  onAddBlog: (newBlog: BlogPost) => void;
  onUpdateBlog: (updated: BlogPost) => void;
  onDeleteBlog: (blogId: string) => void;
  onAddGalleryItem: (newItem: GalleryItem) => void;
  onUpdateGalleryItem: (updated: GalleryItem) => void;
  onDeleteGalleryItem: (galleryId: string) => void;
  onUpdateTeamMember: (updated: TeamMember) => void;
  onAddTeamMember: (member: TeamMember) => void;
  onDeleteTeamMember: (id: string) => void;
  onResetAllData: () => void;
  onNavigate: (page: PageRoute) => void;
  onLogout: () => void;
}

const ImagePicker: React.FC<{ value: string; onChange: (url: string) => void; upload: (file: File) => Promise<string>; catalogue: string[]; label?: string }> = ({ value, onChange, upload, catalogue, label = 'Image' }) => {
  const [mode, setMode] = useState<'upload' | 'catalogue'>('upload');
  const [busy, setBusy] = useState(false);
  const unique = Array.from(new Set(catalogue.filter(Boolean)));
  return (
    <div>
      <label className="block text-xs font-bold text-slate-600 mb-1">{label}</label>
      {value ? <img src={value} alt="" className="mb-3 w-24 h-24 rounded-xl object-cover border border-sky-200 bg-white" /> : <div className="mb-3 w-24 h-24 rounded-xl border-2 border-dashed border-sky-200 bg-[#F4F7FB] flex items-center justify-center text-[11px] text-slate-400">No image</div>}
      <div className="flex gap-2 mb-3">
        <button type="button" onClick={() => setMode('upload')} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${mode==='upload'?'bg-[#065AA7] text-white':'bg-[#E6EFF8] text-[#065AA7]'}`}>Upload</button>
        <button type="button" onClick={() => setMode('catalogue')} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${mode==='catalogue'?'bg-[#065AA7] text-white':'bg-[#E6EFF8] text-[#065AA7]'}`}>Select from Catalogue</button>
        {value && <button type="button" onClick={() => onChange('')} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-50 text-red-600 cursor-pointer">Remove</button>}
      </div>
      {mode === 'upload' ? (
        <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer">
          <Upload className="w-4 h-4" /> {busy ? 'Uploading...' : 'Upload Image'}
          <input type="file" accept="image/*" className="hidden" disabled={busy} onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; setBusy(true); try { onChange(await upload(f)); } catch {} finally { setBusy(false); e.target.value=''; } }} />
        </label>
      ) : (
        <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-48 overflow-y-auto p-2 rounded-xl border border-sky-200 bg-[#F4F7FB]">
          {unique.map((url) => (
            <button key={url} type="button" onClick={() => onChange(url)} className={`rounded-lg overflow-hidden border-2 cursor-pointer ${value===url?'border-[#065AA7]':'border-transparent hover:border-sky-300'}`}>
              <img src={url} alt="" className="w-full h-14 object-cover bg-white" />
            </button>
          ))}
          {unique.length === 0 && <div className="col-span-full text-xs text-slate-400 p-2">No catalogue images available.</div>}
        </div>
      )}
    </div>
  );
};

export const AdminPage: React.FC<AdminPageProps> = ({
  currentUser,
  products,
  branches,
  blogs,
  gallery,
  orders,
  team,
  onUpdateProduct,
  onAddProduct,
  onDeleteProduct,
  onUpdateOrderStatus,
  onDeleteOrder,
  onUpdateBranch,
  onAddBranch,
  onDeleteBranch,
  onAddBlog,
  onUpdateBlog,
  onDeleteBlog,
  onAddGalleryItem,
  onUpdateGalleryItem,
  onDeleteGalleryItem,
  onUpdateTeamMember,
  onAddTeamMember,
  onDeleteTeamMember,
  onResetAllData,
  onNavigate,
  onLogout,
}) => {
  const isSuper = !!currentUser && (currentUser.role === 'superadmin' || String(currentUser.email || '').toLowerCase() === 'brownjh18@gmail.com');
  const isAuthenticated = !!currentUser && (currentUser.role === 'admin' || currentUser.role === 'superadmin' || isSuper);
  const [adminUser, setAdminUser] = useState<any>(currentUser);
  const [logs, setLogs] = useState<any[]>([]);

  type AdminModule = 'dashboard' | 'products' | 'orders' | 'branches' | 'blogs' | 'gallery' | 'team' | 'users' | 'email' | 'logs' | 'settings';
  const [activeModule, setActiveModule] = useState<AdminModule>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<string[]>(['overview', 'catalog', 'operations', 'people', 'system']);

  const [users, setUsers] = useState<any[]>([]);
  const [adminOrders, setAdminOrders] = useState<CustomerOrder[]>([]);
  const [selectedUserDetail, setSelectedUserDetail] = useState<any | null>(null);
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<CustomerOrder | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{ title: string; message: string; confirmLabel?: string; busyLabel?: string; tone?: 'danger' | 'primary'; onConfirm: () => void | Promise<void> } | null>(null);
  const [emailOverview, setEmailOverview] = useState<any>(null);
  const [emailOverviewLoading, setEmailOverviewLoading] = useState(false);
  const [emailForm, setEmailForm] = useState<{
    type: 'product_update' | 'price_update' | 'blog_update' | 'announcement';
    title: string;
    intro: string;
    message: string;
    subject: string;
    ctaUrl: string;
    ctaLabel: string;
    imageUrl: string;
    testTo: string;
  }>({ type: 'announcement', title: '', intro: '', message: '', subject: '', ctaUrl: '', ctaLabel: '', imageUrl: '', testTo: '' });
  const [emailItems, setEmailItems] = useState<any[]>([]);
  const [attachPriceList, setAttachPriceList] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailTestBusy, setEmailTestBusy] = useState(false);
  const [emailProgress, setEmailProgress] = useState<{ sent: number; failed: number; total: number; done: boolean } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [reportBranchId, setReportBranchId] = useState<string>('');
  const [reportBusy, setReportBusy] = useState<string | null>(null);
  const [refundForm, setRefundForm] = useState<{ status: 'None' | 'Requested' | 'Approved' | 'Processing' | 'Refunded' | 'Rejected'; amount: string; reason: string; notes: string }>({ status: 'Requested', amount: '', reason: '', notes: '' });
  const [paymentForm, setPaymentForm] = useState<{ status: 'unpaid' | 'pending' | 'completed' | 'failed'; confirmationCode: string }>({ status: 'unpaid', confirmationCode: '' });
  const [deliveryForm, setDeliveryForm] = useState<{ dispatchMethod: 'motorcycle' | 'pickup' | 'batch_vehicle' | ''; deliveryPersonnelContact: string; deliveryFeeUgx: string }>({ dispatchMethod: '', deliveryPersonnelContact: '', deliveryFeeUgx: '' });
  const selectedReportBranch = branches.find((b) => b.id === reportBranchId) || branches.find((b) => b.isHeadquarters) || branches[0] || null;
  useEffect(() => {
    if (!reportBranchId && branches.length) setReportBranchId(((branches.find((b) => b.isHeadquarters) || branches[0]).id));
  }, [branches, reportBranchId]);

  useEffect(() => {
    if (!selectedOrderDetail) return;
    const o = adminOrders.find((x) => x.id === selectedOrderDetail.id) || selectedOrderDetail;
    setRefundForm({
      status: (o.refundStatus && o.refundStatus !== 'None' ? o.refundStatus : 'Requested') as any,
      amount: String(o.refundAmountUgx ?? o.totalAmountUgx ?? ''),
      reason: o.refundReason || '',
      notes: o.refundNotes || '',
    });
    setPaymentForm({
      status: (o.paymentStatus || 'unpaid') as any,
      confirmationCode: o.paymentConfirmationCode || '',
    });
    setDeliveryForm({
      dispatchMethod: (o.dispatchMethod || '') as any,
      deliveryPersonnelContact: o.deliveryPersonnelContact || '',
      deliveryFeeUgx: o.deliveryFeeUgx !== undefined ? String(o.deliveryFeeUgx) : '',
    });
  }, [selectedOrderDetail?.id, adminOrders]);

  const reportOrders = selectedReportBranch ? adminOrders.filter((o) => o.branchId === selectedReportBranch.id) : adminOrders;
  const handleExportOrders = async (mode: 'download' | 'whatsapp' | 'email') => {
    try {
      setReportBusy(`orders-${mode}`);
      const { doc, filename } = await generateOrdersReportPdf(reportOrders, selectedReportBranch);
      if (mode === 'download') {
        downloadPdf(doc, filename);
      } else {
        await shareOrSendPdf(doc, filename, {
          method: mode,
          phone: selectedReportBranch?.phones?.[0],
          email: selectedReportBranch?.email,
          subject: `Kaffiika Orders Report - ${selectedReportBranch?.name || 'Branch'}`,
          message: `Kaffiika Orders Report for ${selectedReportBranch?.name || 'selected branch'} (${reportOrders.length} orders).`,
        });
      }
      notify(mode === 'download' ? 'Orders report downloaded.' : `Orders report prepared for ${mode}.`);
    } catch (e: any) {
      notify(e?.message || 'Failed to generate orders report.');
    } finally {
      setReportBusy(null);
    }
  };

  const handleExportLogs = async (mode: 'download' | 'whatsapp' | 'email') => {
    try {
      setReportBusy(`logs-${mode}`);
      const { doc, filename } = await generateLogsReportPdf(logs, selectedReportBranch);
      if (mode === 'download') {
        downloadPdf(doc, filename);
      } else {
        await shareOrSendPdf(doc, filename, {
          method: mode,
          phone: selectedReportBranch?.phones?.[0],
          email: selectedReportBranch?.email,
          subject: `Kaffiika Logs Report - ${selectedReportBranch?.name || 'Branch'}`,
          message: `Kaffiika System Activity Logs report (${logs.length} entries).`,
        });
      }
      notify(mode === 'download' ? 'Logs report downloaded.' : `Logs report prepared for ${mode}.`);
    } catch (e: any) {
      notify(e?.message || 'Failed to generate logs report.');
    } finally {
      setReportBusy(null);
    }
  };

  const quoteOrders = adminOrders.filter((o) => !(o.paymentMethod === 'pesapal' && o.paymentStatus === 'completed'));
  const mobileMoneyCompletedOrders = adminOrders.filter((o) => o.paymentMethod === 'pesapal' && o.paymentStatus === 'completed');
  const handleExportOrder = async (order: CustomerOrder, mode: 'download' | 'whatsapp' | 'email') => {
    try {
      setReportBusy(`order-${order.id}-${mode}`);
      const branch = branches.find((b) => b.id === order.branchId) || selectedReportBranch;
      const images = Object.fromEntries(products.map((p) => [p.id, p.imageUrl]));
      const { doc, filename } = await generateOrderReportPdf(order, branch, images);
      if (mode === 'download') downloadPdf(doc, filename);
      else await shareOrSendPdf(doc, filename, { method: mode, phone: branch?.phones?.[0], email: branch?.email, subject: `Kaffiika Order Report - ${order.reference}`, message: `Kaffiika order report for ${order.reference} (${order.customerName}).` });
      notify(mode === 'download' ? 'Order report downloaded.' : `Order report prepared for ${mode}.`);
    } catch (e: any) { notify(e?.message || 'Failed to generate order report.'); }
    finally { setReportBusy(null); }
  };
  const handleExportPipeline = async (mode: 'download' | 'whatsapp' | 'email') => {
    try {
      setReportBusy(`pipeline-${mode}`);
      const { doc, filename } = await generatePipelineReportPdf(adminOrders, selectedReportBranch);
      if (mode === 'download') {
        downloadPdf(doc, filename);
      } else {
        await shareOrSendPdf(doc, filename, {
          method: mode,
          phone: selectedReportBranch?.phones?.[0],
          email: selectedReportBranch?.email,
          subject: `Kaffiika Transaction Pipeline Report - ${selectedReportBranch?.name || 'Branch'}`,
          message: `Kaffiika Transaction Pipeline report: ${quoteOrders.length} quote/proforma orders, ${mobileMoneyCompletedOrders.length} mobile money completed orders.`,
        });
      }
      notify(mode === 'download' ? 'Pipeline report downloaded.' : `Pipeline report prepared for ${mode}.`);
    } catch (e: any) {
      notify(e?.message || 'Failed to generate pipeline report.');
    } finally {
      setReportBusy(null);
    }
  };

  const refreshAdminData = async () => {
    try {
      const [me, u, o, l] = await Promise.all([api.adminMe().catch(() => null), api.adminUsers().catch(() => null), api.adminOrders().catch(() => null), api.adminLogs().catch(() => null)]);
      if (me && !me.error) setAdminUser(me);
      if (Array.isArray(u)) setUsers(u);
      if (Array.isArray(l)) setLogs(l);
      if (Array.isArray(o)) setAdminOrders(o);
      return { users: u, orders: o, logs: l };
    } catch {
      return null;
    }
  };

  const refreshEmailOverview = async () => {
    try {
      setEmailOverviewLoading(true);
      const r = await api.adminEmailOverview();
      if (r && !r.error) setEmailOverview(r);
      return r;
    } catch {
      return null;
    } finally {
      setEmailOverviewLoading(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated) { refreshAdminData(); }
  }, [isAuthenticated]);

  useEffect(() => {
    if (activeModule === 'users' || activeModule === 'logs' || activeModule === 'orders') {
      refreshAdminData();
    }
    if (activeModule === 'email') {
      refreshEmailOverview();
    }
  }, [activeModule]);

  // Product Management State
  const [productSearch, setProductSearch] = useState('');
  const [productCatFilter, setProductCatFilter] = useState<FeedCategory>('All');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editingTeam, setEditingTeam] = useState<TeamMember | null>(null);
  const [editingBlog, setEditingBlog] = useState<BlogPost | null>(null);
  const [editingGallery, setEditingGallery] = useState<GalleryItem | null>(null);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [isAddingProduct, setIsAddingProduct] = useState(false);
  const [isAddingBlog, setIsAddingBlog] = useState(false);
  const [isAddingGallery, setIsAddingGallery] = useState(false);
  const [isAddingTeam, setIsAddingTeam] = useState(false);
  const [isAddingBranch, setIsAddingBranch] = useState(false);
  const [galleryUploadBusy, setGalleryUploadBusy] = useState(false);
  const [newProductForm, setNewProductForm] = useState<{
    name: string;
    code: string;
    category: Exclude<FeedCategory, 'All'>;
    weightKg: number;
    priceUgx: number;
    brand: 'Koudijs' | 'Kaffiika';
    feedType: Product['feedType'];
    summary: string;
    keySpec: string;
    imageUrl: string;
  }>({
    name: '',
    code: '',
    category: 'Layers',
    weightKg: 50,
    priceUgx: 200000,
    brand: 'Koudijs',
    feedType: 'Concentrate',
    summary: 'Customized high-performance feed ration for Ugandan livestock farmers.',
    keySpec: '50kg Commercial Bag • Official Formula',
    imageUrl: KAFFIIKA_ASSETS.productUploads.layers,
  });

  // Branch Management State
  const [branchSearch, setBranchSearch] = useState('');
  const [newBranchForm, setNewBranchForm] = useState<{
    name: string;
    manager: string;
    phone: string;
    email: string;
    region: Branch['region'];
    districtOrArea: string;
  }>({
    name: '',
    manager: '',
    phone: '+256 ',
    email: '',
    region: 'Wakiso & Central',
    districtOrArea: '',
  });

  // Blog Management State
  const [newBlogForm, setNewBlogForm] = useState({
    title: '',
    category: 'News',
    summary: '',
    location: '',
    imageUrl: '/kaffiika-media/public/uploads/images/default.jpg',
    videoUrl: '',
    linkUrl: '',
    linkLabel: '',
    content: '',
  });

  const [newTeamForm, setNewTeamForm] = useState({
    name: '', role: '', email: '', phone: '+256 ', department: 'Regional Sales Management' as TeamMember['department'], bio: '', photoUrl: '',
  });

  // Gallery Management State
  const [newGalleryForm, setNewGalleryForm] = useState({
    url: '', title: '', activity: '', description: '',
  });

  const [adminToast, setAdminToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setAdminToast(msg);
    setTimeout(() => setAdminToast(null), 2600);
  };

  const fileToDataUrl = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  const uploadFile = async (file: File, folder: string) => {
    const dataUrl = await fileToDataUrl(file);
    const r = await api.upload(dataUrl, folder, file.name);
    return r.url as string;
  };

  const handleGalleryUpload = async (file: File, mode: 'new' | 'edit') => {
    try {
      setGalleryUploadBusy(true);
      const url = await uploadFile(file, 'gallery');
      if (mode === 'new') setNewGalleryForm((prev) => ({ ...prev, url }));
      else setEditingGallery((prev) => (prev ? { ...prev, url } : prev));
      notify('Gallery photo uploaded.');
    } catch (err: any) {
      notify(err?.message || 'Upload failed');
    } finally {
      setGalleryUploadBusy(false);
    }
  };

  const handleCreateGallerySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGalleryForm.url) {
      notify('Please upload a photo first.');
      return;
    }
    if (!newGalleryForm.title.trim()) return;
    const created: GalleryItem = {
      id: `gal-${Date.now()}`,
      url: newGalleryForm.url,
      title: newGalleryForm.title.trim(),
      activity: newGalleryForm.activity.trim() || 'Gallery',
      description: newGalleryForm.description.trim(),
    };
    onAddGalleryItem(created);
    setNewGalleryForm({ url: '', title: '', activity: '', description: '' });
    setIsAddingGallery(false);
    notify('Gallery photo published.');
  };

  // KPIs
  const totalRevenueUgx = adminOrders.reduce((s, o) => s + o.totalAmountUgx, 0);
  const pendingOrdersCount = adminOrders.filter((o) => o.status === 'Pending').length;
  const totalInventoryBags = products.reduce(
    (s, p) => s + (p.stockBags ?? 200),
    0
  );
  const lowStockCount = products.filter(
    (p) => p.stockStatus === 'Low Stock' || p.stockStatus === 'Out of Stock'
  ).length;

  const filteredAdminProducts = products.filter((p) => {
    const matchesCat =
      productCatFilter === 'All' || p.category === productCatFilter;
    const q = productSearch.trim().toLowerCase();
    const matchesQ =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.code.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q);
    return matchesCat && matchesQ;
  });

  const handleCreateProductSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextId = Math.max(...products.map((p) => p.id), 60) + 1;
    const created: Product = {
      id: nextId,
      name: newProductForm.name,
      code: newProductForm.code || newProductForm.name.slice(0, 8).toUpperCase(),
      category: newProductForm.category,
      units: `${newProductForm.weightKg}kg bag`,
      weightKg: Number(newProductForm.weightKg),
      priceUgx: Number(newProductForm.priceUgx),
      brand: newProductForm.brand,
      feedType: newProductForm.feedType,
      summary: newProductForm.summary,
      targetStage: `${newProductForm.category} Production Stage`,
      keySpec: newProductForm.keySpec,
      inclusionOrDosage: 'Follow Kaffiika technical mixing chart',
      benefits: [
        'High digestibility and feed conversion efficiency',
        'Formulated for Ugandan farm conditions',
        'Backed by Kaffiika technical support',
      ],
      imageUrl: newProductForm.imageUrl,
      stockStatus: 'In Stock',
      stockBags: 250,
    };
    onAddProduct(created);
    setIsAddingProduct(false);
    notify(`Created new product: ${created.name} (UGX ${created.priceUgx.toLocaleString()})`);
  };

  const handleCreateBranchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBranchForm.name.trim()) return;
    const created: Branch = {
      id: `branch-${Date.now()}`,
      name: newBranchForm.name,
      manager: newBranchForm.manager || 'Branch Manager',
      phones: [newBranchForm.phone || '+256 782 478 743'],
      email: newBranchForm.email.trim() || '',
      region: newBranchForm.region,
      districtOrArea: newBranchForm.districtOrArea || newBranchForm.name,
      mapCoords: { x: 52, y: 62 },
    };
    onAddBranch(created);
    setNewBranchForm({
      name: '',
      manager: '',
      phone: '+256 ',
      email: '',
      region: 'Wakiso & Central',
      districtOrArea: '',
    });
    notify(`Added new branch: ${created.name}`);
    setIsAddingBranch(false);
  };

  const handleCreateBlogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBlogForm.title.trim()) return;
    const created: BlogPost = {
      id: `blog-${Date.now()}`,
      title: newBlogForm.title,
      date: new Date().toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        year: 'numeric',
      }),
      author: 'Admin',
      category: newBlogForm.category,
      summary: newBlogForm.summary,
      location: newBlogForm.location || undefined,
      imageUrl: newBlogForm.imageUrl,
      videoUrl: newBlogForm.videoUrl || undefined,
      linkUrl: newBlogForm.linkUrl || undefined,
      linkLabel: newBlogForm.linkLabel || undefined,
      content: newBlogForm.content
        .split('\n')
        .filter((l) => l.trim().length > 0),
    };
    onAddBlog(created);
    setNewBlogForm({
      title: '',
      category: 'News',
      summary: '',
      location: '',
      imageUrl: '/kaffiika-media/public/uploads/images/default.jpg',
      videoUrl: '',
      linkUrl: '',
      linkLabel: '',
      content: '',
    });
    notify(`Published blog post: ${created.title}`);
    setIsAddingBlog(false);
  };

  const productToEmailItem = (p: Product) => ({
    title: p.name,
    subtitle: `${p.units} • ${p.category}`,
    meta: `Code: ${p.code}`,
    price: p.priceUgx,
    imageUrl: p.imageUrl,
    url: '/products',
  });

  const prefillEmailFromProduct = (id: string) => {
    const p = products.find((x) => String(x.id) === String(id));
    if (!p) return;
    const isPrice = emailForm.type === 'price_update';
    setEmailForm((prev) => ({
      ...prev,
      type: prev.type === 'price_update' ? 'price_update' : 'product_update',
      title: p.name,
      intro: isPrice ? `Updated price for ${p.name} (${p.units}).` : `We have an update on ${p.name}.`,
      message: `${p.summary}\n\nPrice: UGX ${p.priceUgx.toLocaleString()} (${p.units})\nCode: ${p.code}`,
      subject: '',
      imageUrl: p.imageUrl,
      ctaUrl: '/products',
      ctaLabel: 'View Products',
    }));
    setEmailItems([productToEmailItem(p)]);
  };

  const prefillEmailFromBlog = (id: string) => {
    const post = blogs.find((b) => b.id === id);
    if (!post) return;
    const paras = [post.summary, ...(post.content || [])].map((s) => String(s || '').trim()).filter(Boolean);
    setEmailForm((prev) => ({
      ...prev,
      type: 'blog_update',
      title: post.title,
      intro: 'We have published a new update on the Kaffiika Animal Feeds blog.',
      message: paras.join('\n\n'),
      subject: '',
      imageUrl: post.imageUrl || '',
      ctaUrl: post.linkUrl || '/media-gallery',
      ctaLabel: post.linkLabel || 'Read More',
    }));
    setEmailItems([]);
  };

  const buildEmailPayload = () => {
    const usePriceList = attachPriceList && (emailForm.type === 'product_update' || emailForm.type === 'price_update');
    return {
      type: emailForm.type,
      title: emailForm.title.trim(),
      intro: emailForm.intro.trim(),
      message: emailForm.message.trim(),
      subject: emailForm.subject.trim(),
      ctaUrl: emailForm.ctaUrl.trim(),
      ctaLabel: emailForm.ctaLabel.trim(),
      imageUrl: emailForm.imageUrl.trim(),
      items: usePriceList ? products.map(productToEmailItem) : emailItems,
    };
  };

  const sendTestEmailUpdate = async () => {
    const to = emailForm.testTo.trim();
    if (!to) { notify('Enter a test email address first.'); return; }
    const payload = buildEmailPayload();
    if (!payload.title) { notify('Headline is required.'); return; }
    if (!payload.message && !payload.items.length) { notify('Add a message or product highlights.'); return; }
    try {
      setEmailTestBusy(true);
      await api.adminSendTestEmail({ ...payload, testTo: to });
      notify(`Test email sent to ${to}.`);
    } catch (e: any) { notify(e?.message || 'Could not send test email.'); }
    finally { setEmailTestBusy(false); }
  };

  const runEmailBroadcast = async () => {
    const basePayload = buildEmailPayload();
    if (!basePayload.title) { notify('Headline is required.'); return; }
    if (!basePayload.message && !basePayload.items.length) { notify('Add a message or product highlights.'); return; }
    const totals = { sent: 0, failed: 0, total: Number(emailOverview?.audience?.total) || 0 };
    try {
      setEmailBusy(true);
      setEmailProgress({ sent: 0, failed: 0, total: totals.total, done: false });
      let cursor: string | null = null;
      let done = false;
      for (let i = 0; i < 300; i += 1) {
        const r = await api.adminBroadcastEmail({ ...basePayload, cursor, batchSize: 5 });
        const b = r?.batch || {};
        totals.sent += Number(b.sent) || 0;
        totals.failed += Number(b.failed) || 0;
        totals.total = Number(r?.audienceTotal ?? totals.total) || totals.total;
        done = !!b.done;
        setEmailProgress({ sent: totals.sent, failed: totals.failed, total: totals.total, done });
        if (done) break;
        if (!b.nextCursor || b.nextCursor === cursor) break;
        cursor = b.nextCursor;
      }
      notify(`Email update finished: ${totals.sent} sent, ${totals.failed} failed.`);
      refreshEmailOverview();
      refreshAdminData();
    } catch (e: any) {
      notify(e?.message || 'Could not send email update.');
      setEmailProgress((prev) => (prev ? { ...prev, done: true } : prev));
    } finally {
      setEmailBusy(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-[82vh] bg-blue-mesh flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl max-w-md w-full p-8 border border-sky-200 shadow-2xl text-center">
          <img src={KAFFIIKA_ASSETS.logo} alt="Kaffiika Animal Feeds" className="h-12 object-contain mx-auto mb-4" />
          <div className="w-14 h-14 rounded-2xl bg-[#E6EFF8] text-[#065AA7] flex items-center justify-center mx-auto mb-4"><Shield className="w-7 h-7" /></div>
          <h1 className="text-xl font-bold text-[#0A1E3C] mb-2">Admin Access Required</h1>
          <p className="text-sm text-slate-500 mb-6">
            {currentUser ? 'Your account does not have admin access. Contact the super admin to be assigned an admin role.' : 'Sign in with an admin account to access the dashboard.'}
          </p>
          <button type="button" onClick={() => onNavigate('/')} className="w-full py-3.5 px-5 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white font-bold text-sm shadow-lg cursor-pointer">Go to Home</button>
        </div>
      </div>
    );
  }

  const navGroups: { id: string; label: string; icon: React.ElementType; items: { id: AdminModule; label: string; icon: React.ElementType; badge?: string }[] }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    ]},
    { id: 'catalog', label: 'Catalog', icon: Package, items: [
      { id: 'products', label: `Products (${products.length})`, icon: Package },
      { id: 'blogs', label: `News & Blogs (${blogs.length})`, icon: FileText },
      { id: 'gallery', label: `Photo Gallery (${gallery.length})`, icon: ImageIcon },
    ]},
    { id: 'operations', label: 'Operations', icon: ShoppingBag, items: [
      { id: 'orders', label: `Orders (${adminOrders.length})`, icon: ShoppingBag, badge: pendingOrdersCount > 0 ? `${pendingOrdersCount}` : undefined },
      { id: 'branches', label: `Branches (${branches.length})`, icon: MapPin },
    ]},
    { id: 'people', label: 'People', icon: Users, items: [
      { id: 'team', label: `Team (${team.length})`, icon: User },
      { id: 'users', label: `Users (${users.length})`, icon: Users },
    ]},
    { id: 'system', label: 'System', icon: Settings, items: [
      { id: 'email', label: 'Email Updates', icon: Mail },
      { id: 'logs', label: `Logs (${logs.length})`, icon: FileText },
      { id: 'settings', label: 'Settings', icon: Settings },
    ]},
  ];

  const activeGroup = navGroups.find((g) => g.items.some((i) => i.id === activeModule))?.id || 'overview';
  const toggleGroup = (id: string) => setExpandedGroups((prev) => prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]);
  const goTo = (id: AdminModule) => { setActiveModule(id); setMobileNavOpen(false); };

  const SidebarContent = ({ mobile = false }: { mobile?: boolean }) => (
    <div className="h-full flex flex-col">
      <div className="px-4 py-4 border-b border-sky-200/70 flex items-center justify-between">
        <div>
          <div className="text-xs font-mono-tech font-bold text-[#065AA7] uppercase tracking-wider">Admin</div>
          <div className="text-sm font-bold text-[#0A1E3C]">Dashboard Menu</div>
        </div>
        {mobile && <button type="button" onClick={() => setMobileNavOpen(false)} className="p-2 rounded-lg hover:bg-slate-100 cursor-pointer"><X className="w-4 h-4" /></button>}
      </div>
      <nav className="flex-1 overflow-y-auto p-3 space-y-2">
        {navGroups.map((group) => {
          const GroupIcon = group.icon;
          const expanded = expandedGroups.includes(group.id);
          const groupActive = activeGroup === group.id;
          return (
            <div key={group.id} className="rounded-xl border border-sky-100 overflow-hidden">
              <button type="button" onClick={() => toggleGroup(group.id)} className={`w-full px-3 py-2.5 flex items-center justify-between text-left cursor-pointer ${groupActive ? 'bg-[#E6EFF8] text-[#065AA7]' : 'bg-white text-[#0A1E3C] hover:bg-slate-50'}`}>
                <span className="flex items-center gap-2 text-sm font-bold"><GroupIcon className="w-4 h-4" />{group.label}</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${expanded ? 'rotate-180' : ''}`} />
              </button>
              {expanded && (
                <div className="p-1.5 bg-white border-t border-sky-100 space-y-1">
                  {group.items.map((item) => {
                    const ItemIcon = item.icon;
                    const active = activeModule === item.id;
                    return (
                      <button key={item.id} type="button" onClick={() => goTo(item.id)} className={`w-full px-3 py-2 rounded-lg flex items-center justify-between text-left text-xs font-semibold cursor-pointer ${active ? 'bg-[#065AA7] text-white' : 'text-slate-700 hover:bg-[#F4F7FB]'}`}>
                        <span className="flex items-center gap-2"><ItemIcon className="w-4 h-4" />{item.label}</span>
                        {item.badge && <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono-tech font-bold ${active ? 'bg-white/20 text-white' : 'bg-[#F59E0B] text-[#061A36]'}`}>{item.badge}</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>
      <div className="p-3 border-t border-sky-200 space-y-2">
        <button type="button" onClick={() => { onNavigate('/products'); setMobileNavOpen(false); }} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[#F4F7FB] hover:bg-[#E6EFF8] text-[#065AA7] text-xs font-bold cursor-pointer">
          <ExternalLink className="w-4 h-4" /> View Storefront
        </button>
        <button type="button" onClick={() => { setMobileNavOpen(false); onLogout(); }} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold cursor-pointer">
          <LogOut className="w-4 h-4" /> Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F7FB] pb-20 md:pb-0">
      {/* Admin Toast Notification */}
      {adminToast && (
        <div className="fixed bottom-24 md:bottom-6 right-4 md:right-6 z-50 bg-[#061A36] text-white px-5 py-3.5 rounded-xl shadow-2xl border-2 border-[#F59E0B] flex items-center gap-2.5 text-xs sm:text-sm font-bold">
          <CheckCircle2 className="w-4 h-4 text-[#F59E0B]" />
          <span>{adminToast}</span>
        </div>
      )}

      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex gap-6 items-start">
          <aside className="hidden md:block w-72 shrink-0 sticky top-4">
            <div className="bg-white border border-sky-200 rounded-2xl shadow-sm overflow-y-auto max-h-[calc(100vh-2rem)]">
              <SidebarContent />
            </div>
          </aside>
          <main className="flex-1 min-w-0">

        {/* ==================== MODULE 1: EXECUTIVE DASHBOARD ==================== */}
        {activeModule === 'dashboard' && (
          <div className="space-y-8">
            {/* 4 KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <div className="bg-white p-6 rounded-2xl border border-sky-200 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500 mb-2">
                  <span>Order Pipeline Value</span>
                  <TrendingUp className="w-4 h-4 text-[#065AA7]" />
                </div>
                <div className="font-mono-tech text-2xl font-bold text-[#065AA7]">
                  UGX {totalRevenueUgx.toLocaleString()}
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Across {adminOrders.length} active proforma & branch orders
                </div>
              </div>

              <div className="bg-white p-6 rounded-2xl border border-sky-200 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500 mb-2">
                  <span>Active Feed Products</span>
                  <Package className="w-4 h-4 text-[#0284C7]" />
                </div>
                <div className="font-mono-tech text-2xl font-bold text-[#0A1E3C]">
                  {products.length} Products
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  {totalInventoryBags.toLocaleString()} total bags in branch stock
                </div>
              </div>

              <div className="bg-white p-6 rounded-2xl border border-sky-200 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500 mb-2">
                  <span>Ugandan Branch Network</span>
                  <Building2 className="w-4 h-4 text-[#F59E0B]" />
                </div>
                <div className="font-mono-tech text-2xl font-bold text-[#0A1E3C]">
                  {branches.length} Branches
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Kampala HQ + Central, Eastern & Western
                </div>
              </div>

              <div className="bg-white p-6 rounded-2xl border border-sky-200 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500 mb-2">
                  <span>Pending Dispatch / Alerts</span>
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                </div>
                <div className="font-mono-tech text-2xl font-bold text-[#0A1E3C]">
                  {pendingOrdersCount} Pending Orders
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  {lowStockCount} products marked low/out of stock
                </div>
              </div>
            </div>

            {/* Category Breakdown & Recent Orders */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-6 bg-white rounded-2xl p-6 border border-sky-200 shadow-2xs">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-bold text-[#0A1E3C]">
                    Catalog Breakdown by Species Category
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveModule('products')}
                    className="text-xs font-bold text-[#065AA7] hover:underline cursor-pointer"
                  >
                    Manage Prices →
                  </button>
                </div>

                <div className="space-y-3">
                  {(
                    [
                      'Chicks',
                      'Broilers',
                      'Layers',
                      'Piggery',
                      'Dairy',
                      'Speciality Products',
                      'Fish',
                    ] as const
                  ).map((cat) => {
                    const catProds = products.filter((p) => p.category === cat);
                    const avgPrice =
                      catProds.length > 0
                        ? Math.round(
                            catProds.reduce((s, p) => s + p.priceUgx, 0) /
                              catProds.length
                          )
                        : 0;
                    const pct = Math.round((catProds.length / products.length) * 100);

                    return (
                      <div
                        key={cat}
                        className="p-3.5 rounded-xl bg-[#F4F7FB] border border-sky-100"
                      >
                        <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                          <span className="text-[#0A1E3C]">
                            {cat} ({catProds.length} products)
                          </span>
                          <span className="font-mono-tech text-[#065AA7]">
                            Avg: UGX {avgPrice.toLocaleString()}
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-sky-100 overflow-hidden">
                          <div
                            className="h-full bg-[#065AA7] rounded-full"
                            style={{ width: `${Math.max(8, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Recent Customer Orders */}
              <div className="lg:col-span-6 bg-white rounded-2xl p-6 border border-sky-200 shadow-2xs">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-bold text-[#0A1E3C]">
                    Recent Customer Feed Orders
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveModule('orders')}
                    className="text-xs font-bold text-[#065AA7] hover:underline cursor-pointer"
                  >
                    View All Orders →
                  </button>
                </div>

                <div className="space-y-3">
                  {adminOrders.slice(0, 5).map((ord) => (
                    <div
                      key={ord.id}
                      className="p-4 rounded-xl bg-[#F4F7FB] border border-sky-200 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tech text-xs font-bold text-[#065AA7]">
                            {ord.reference}
                          </span>
                          <span className="text-xs font-bold text-[#0A1E3C]">
                            {ord.customerName}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {ord.branchName} • {ord.totalBags} bags ({ord.totalWeightKg} kg)
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="font-mono-tech text-sm font-bold text-[#065AA7]">
                          UGX {ord.totalAmountUgx.toLocaleString()}
                        </div>
                        <select
                          value={ord.status}
                          onChange={async (e) => {
                            const status = e.target.value as CustomerOrder['status'];
                            try { await api.adminUpdateOrderStatus(ord.id, status); } catch {}
                            onUpdateOrderStatus(ord.id, status);
                            setAdminOrders((prev) => prev.map((o) => o.id === ord.id ? { ...o, status } : o));
                            notify(`Updated order ${ord.reference} to ${status}`);
                          }}
                          className="mt-1 px-2 py-0.5 rounded bg-white border border-sky-300 text-[11px] font-bold text-[#0A1E3C]"
                        >
                          <option value="Pending">Pending</option>
                          <option value="Processing">Processing</option>
                          <option value="Dispatched">Dispatched</option>
                          <option value="Completed">Completed</option>
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== MODULE 2: PRODUCTS & PRICING CRUD ==================== */}
        {activeModule === 'products' && (
          <div className="space-y-6">
            <div className="bg-white p-5 rounded-2xl border border-sky-200 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
              <div className="flex flex-1 flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Filter products by name or code..."
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm"
                  />
                </div>
                <select
                  value={productCatFilter}
                  onChange={(e) =>
                    setProductCatFilter(e.target.value as FeedCategory)
                  }
                  className="px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-xs font-bold text-[#0A1E3C]"
                >
                  <option value="All">All Categories ({products.length})</option>
                  <option value="Chicks">Chicks</option>
                  <option value="Broilers">Broilers</option>
                  <option value="Layers">Layers</option>
                  <option value="Piggery">Piggery</option>
                  <option value="Dairy">Dairy</option>
                  <option value="Speciality Products">Speciality Products</option>
                  <option value="Fish">Fish</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => setIsAddingProduct(true)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add New Feed Product</span>
              </button>
            </div>

            {/* Add New Product Form Modal */}
            {isAddingProduct && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setIsAddingProduct(false)}>
                <div className="absolute inset-0 bg-black/40" />
                <div className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl p-6 border border-sky-200 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-bold text-[#0A1E3C]">
                    Add New Feed Product to Kaffiika Catalog
                  </h3>
                  <button
                    type="button"
                    onClick={() => setIsAddingProduct(false)}
                    className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form
                  onSubmit={handleCreateProductSubmit}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
                >
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Product Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={newProductForm.name}
                      onChange={(e) =>
                        setNewProductForm({
                          ...newProductForm,
                          name: e.target.value,
                        })
                      }
                      placeholder="e.g. Koudijs Super Grower"
                      className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Product Code *
                    </label>
                    <input
                      type="text"
                      required
                      value={newProductForm.code}
                      onChange={(e) =>
                        setNewProductForm({
                          ...newProductForm,
                          code: e.target.value,
                        })
                      }
                      placeholder="e.g. KSG 25"
                      className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm font-mono-tech"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Category *
                    </label>
                    <select
                      value={newProductForm.category}
                      onChange={(e) =>
                        setNewProductForm({
                          ...newProductForm,
                          category: e.target.value as Exclude<FeedCategory, 'All'>,
                        })
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm"
                    >
                      <option value="Chicks">Chicks</option>
                      <option value="Broilers">Broilers</option>
                      <option value="Layers">Layers</option>
                      <option value="Piggery">Piggery</option>
                      <option value="Dairy">Dairy</option>
                      <option value="Speciality Products">Speciality Products</option>
                      <option value="Fish">Fish</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Bag Weight (KG) *
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      value={newProductForm.weightKg}
                      onChange={(e) =>
                        setNewProductForm({
                          ...newProductForm,
                          weightKg: Number(e.target.value),
                        })
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm font-mono-tech"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Unit Price (UGX) *
                    </label>
                    <input
                      type="number"
                      required
                      min={1000}
                      step={500}
                      value={newProductForm.priceUgx}
                      onChange={(e) =>
                        setNewProductForm({
                          ...newProductForm,
                          priceUgx: Number(e.target.value),
                        })
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm font-mono-tech"
                    />
                  </div>

                  <div className="sm:col-span-2 lg:col-span-3">
                    <ImagePicker
                      label="Official Kaffiika Product Image"
                      value={newProductForm.imageUrl}
                      onChange={(url) => setNewProductForm({ ...newProductForm, imageUrl: url })}
                      upload={(f) => uploadFile(f, 'products')}
                      catalogue={[...Object.values(KAFFIIKA_ASSETS.productUploads), ...products.map((p) => p.imageUrl)]}
                    />
                  </div>

                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Technical Summary
                    </label>
                    <input
                      type="text"
                      value={newProductForm.summary}
                      onChange={(e) =>
                        setNewProductForm({
                          ...newProductForm,
                          summary: e.target.value,
                        })
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm"
                    />
                  </div>

                  <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsAddingProduct(false)}
                      className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-xl bg-[#065AA7] text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Save Product to Storefront
                    </button>
                  </div>
                </form>
                </div>
              </div>
            )}

            {/* Edit Product Modal */}
            {editingProduct && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setEditingProduct(null)}>
                <div className="absolute inset-0 bg-black/40" />
                <div className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl p-6 border border-sky-200 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold text-[#0A1E3C]">Edit Product: {editingProduct.name}</h3>
                    <button type="button" onClick={() => setEditingProduct(null)} className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Product Name</label><input type="text" value={editingProduct.name} onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Product Code</label><input type="text" value={editingProduct.code} onChange={(e) => setEditingProduct({ ...editingProduct, code: e.target.value })} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm font-mono-tech" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Unit Price (UGX)</label><input type="number" value={editingProduct.priceUgx} onChange={(e) => setEditingProduct({ ...editingProduct, priceUgx: Number(e.target.value) })} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm font-mono-tech font-bold text-[#065AA7]" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Units</label><input type="text" value={editingProduct.units} onChange={(e) => setEditingProduct({ ...editingProduct, units: e.target.value })} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Stock (Bags)</label><input type="number" value={editingProduct.stockBags ?? 0} onChange={(e) => setEditingProduct({ ...editingProduct, stockBags: Number(e.target.value) })} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div className="sm:col-span-3"><label className="block text-xs font-bold text-slate-600 mb-1">Summary</label><input type="text" value={editingProduct.summary} onChange={(e) => setEditingProduct({ ...editingProduct, summary: e.target.value })} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div className="sm:col-span-3">
                      <ImagePicker
                        label="Product Image"
                        value={editingProduct.imageUrl}
                        onChange={(url) => setEditingProduct({ ...editingProduct, imageUrl: url })}
                        upload={(f) => uploadFile(f, 'products')}
                        catalogue={[...Object.values(KAFFIIKA_ASSETS.productUploads), ...products.map((p) => p.imageUrl)]}
                      />
                    </div>
                  </div>
                  <div className="mt-4 flex justify-end gap-2">
                    <button type="button" onClick={() => setEditingProduct(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold cursor-pointer">Cancel</button>
                    <button type="button" onClick={() => { onUpdateProduct(editingProduct); notify(`Saved changes to ${editingProduct.name}`); setEditingProduct(null); }} className="px-5 py-2 rounded-xl bg-[#065AA7] text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"><Save className="w-3.5 h-3.5" /> Update Product</button>
                  </div>
                </div>
              </div>
            )}

            {/* Products Table */}
            <div className="bg-white rounded-2xl border border-sky-200 overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#061A36] text-white text-xs font-mono-tech uppercase">
                      <th className="py-3.5 px-4">Image</th>
                      <th className="py-3.5 px-4">Name & Code</th>
                      <th className="py-3.5 px-4">Category</th>
                      <th className="py-3.5 px-4">Units</th>
                      <th className="py-3.5 px-4">Unit Price (UGX)</th>
                      <th className="py-3.5 px-4">Stock Status</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sky-100 text-sm">
                    {filteredAdminProducts.map((prod) => (
                      <tr key={prod.id} className="hover:bg-[#F4F7FB]">
                        <td className="py-3 px-4">
                          <img
                            src={prod.imageUrl}
                            alt={prod.name}
                            className="w-12 h-12 rounded-lg object-cover border border-sky-200"
                          />
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-[#0A1E3C]">
                            {prod.name}
                          </div>
                          <div className="font-mono-tech text-xs text-[#065AA7]">
                            Code: {prod.code}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2.5 py-1 rounded-full bg-[#E6EFF8] text-[#065AA7] text-xs font-bold">
                            {prod.category}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono-tech text-xs font-bold">
                          {prod.units}
                        </td>
                        <td className="py-3 px-4 font-mono-tech text-xs font-bold text-[#065AA7]">
                          UGX {prod.priceUgx.toLocaleString()}
                        </td>
                        <td className="py-3 px-4">
                          <select
                            value={prod.stockStatus || 'In Stock'}
                            onChange={(e) => {
                              onUpdateProduct({
                                ...prod,
                                stockStatus: e.target.value as Product['stockStatus'],
                              });
                              notify(
                                `${prod.code} marked as ${e.target.value}`
                              );
                            }}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                              prod.stockStatus === 'Out of Stock'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : prod.stockStatus === 'Low Stock'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            <option value="In Stock">In Stock</option>
                            <option value="Low Stock">Low Stock</option>
                            <option value="Out of Stock">Out of Stock</option>
                          </select>
                        </td>
                        <td className="py-3 px-4 text-right space-x-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingProduct(prod)}
                            className="p-2 rounded-lg bg-[#E6EFF8] hover:bg-[#065AA7] hover:text-white text-[#065AA7] cursor-pointer"
                            title="Edit Product"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDialog({
                              title: 'Delete Product',
                              message: `Delete "${prod.name}"? This cannot be undone.`,
                              confirmLabel: 'Delete Product',
                              onConfirm: () => { onDeleteProduct(prod.id); notify(`Deleted ${prod.name}`); },
                            })}
                            className="p-2 rounded-lg bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 cursor-pointer"
                            title="Delete Product"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================== MODULE 3: CUSTOMER ORDERS & DISPATCH ==================== */}
        {activeModule === 'orders' && (
          <div className="space-y-4">
            <div className="bg-white p-5 rounded-2xl border border-sky-200 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-xl font-bold text-[#0A1E3C]">Customer Feed Orders & Proforma Quotes ({adminOrders.length})</h3>
                  <p className="text-xs text-slate-500">Select an order to view full details, update status, or delete.</p>
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[#F4F7FB] border border-sky-100 space-y-3">
                <div className="flex flex-wrap items-center gap-3 justify-between">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Export Orders Report (PDF)</div>
                    <div className="text-[11px] text-slate-500">Header includes Kaffiika logo and selected branch details.</div>
                  </div>
                  <select value={reportBranchId} onChange={(e) => setReportBranchId(e.target.value)} className="px-3 py-2 rounded-xl bg-white border border-sky-300 text-xs font-bold text-[#0A1E3C]">
                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
                <div className="text-[11px] text-slate-600">
                  Branch: <strong>{selectedReportBranch?.name || '-'}</strong> • {selectedReportBranch?.phones?.[0] || 'No phone'} • {selectedReportBranch?.email || 'No email'} • Report orders: <strong>{reportOrders.length}</strong>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={!!reportBusy} onClick={() => handleExportOrders('download')} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer disabled:opacity-60"><Download className="w-4 h-4" />{reportBusy === 'orders-download' ? 'Generating...' : 'Download PDF'}</button>
                  <button type="button" disabled={!!reportBusy || !selectedReportBranch?.email} onClick={() => handleExportOrders('email')} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-sky-200 hover:bg-sky-50 text-[#065AA7] text-xs font-bold cursor-pointer disabled:opacity-60"><Mail className="w-4 h-4" />{reportBusy === 'orders-email' ? 'Preparing...' : 'Send via Email'}</button>
                  <button type="button" disabled={!!reportBusy || !selectedReportBranch?.phones?.[0]} onClick={() => handleExportOrders('whatsapp')} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#061A36] text-xs font-bold cursor-pointer disabled:opacity-60"><MessageCircle className="w-4 h-4" />{reportBusy === 'orders-whatsapp' ? 'Preparing...' : 'Send via WhatsApp'}</button>
                </div>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-sky-200 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-[#0A1E3C]">Transaction Pipeline Summary</h3>
                  <p className="text-xs text-slate-500">Separated accountability view for order quotes/proformas sent and mobile money completed payments.</p>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Order Quotes / Proformas Sent</div>
                  <div className="text-2xl font-bold text-[#0A1E3C] mt-1">{quoteOrders.length}</div>
                  <div className="text-xs text-slate-600 font-mono-tech mt-1">UGX {quoteOrders.reduce((s, o) => s + (Number(o.totalAmountUgx) || 0), 0).toLocaleString()}</div>
                </div>
                <div className="p-4 rounded-xl bg-green-50 border border-green-200">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-green-700">Mobile Money Completed</div>
                  <div className="text-2xl font-bold text-[#0A1E3C] mt-1">{mobileMoneyCompletedOrders.length}</div>
                  <div className="text-xs text-slate-600 font-mono-tech mt-1">UGX {mobileMoneyCompletedOrders.reduce((s, o) => s + (Number(o.totalAmountUgx) || 0), 0).toLocaleString()}</div>
                </div>
                <div className="p-4 rounded-xl bg-[#F4F7FB] border border-sky-200">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#065AA7]">All Orders</div>
                  <div className="text-2xl font-bold text-[#0A1E3C] mt-1">{adminOrders.length}</div>
                  <div className="text-xs text-slate-600 font-mono-tech mt-1">UGX {adminOrders.reduce((s, o) => s + (Number(o.totalAmountUgx) || 0), 0).toLocaleString()}</div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={!!reportBusy} onClick={() => handleExportPipeline('download')} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer disabled:opacity-60"><Download className="w-4 h-4" />{reportBusy === 'pipeline-download' ? 'Generating...' : 'Download Pipeline Report'}</button>
                <button type="button" disabled={!!reportBusy || !selectedReportBranch?.email} onClick={() => handleExportPipeline('email')} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-sky-200 hover:bg-sky-50 text-[#065AA7] text-xs font-bold cursor-pointer disabled:opacity-60"><Mail className="w-4 h-4" />{reportBusy === 'pipeline-email' ? 'Preparing...' : 'Send via Email'}</button>
                <button type="button" disabled={!!reportBusy || !selectedReportBranch?.phones?.[0]} onClick={() => handleExportPipeline('whatsapp')} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#061A36] text-xs font-bold cursor-pointer disabled:opacity-60"><MessageCircle className="w-4 h-4" />{reportBusy === 'pipeline-whatsapp' ? 'Preparing...' : 'Send via WhatsApp'}</button>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-sky-200 overflow-hidden">
              <div className="divide-y divide-sky-100">
                {adminOrders.map((order) => (
                  <button key={order.id} type="button" onClick={() => setSelectedOrderDetail(order)} className="w-full text-left p-4 hover:bg-[#F4F7FB] flex flex-wrap items-center justify-between gap-3 cursor-pointer">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tech text-[11px] font-bold px-2 py-0.5 rounded bg-[#065AA7] text-white">{order.reference}</span>
                        <span className="font-bold text-[#0A1E3C] truncate">{order.customerName}</span>
                        {(() => { const failed = order.paymentMethod === 'pesapal' && order.paymentStatus === 'failed'; return <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${failed ? 'bg-red-100 text-red-700' : order.status === 'Cancelled' ? 'bg-red-100 text-red-700' : order.status === 'Completed' ? 'bg-green-100 text-green-700' : order.status === 'Dispatched' ? 'bg-blue-100 text-blue-700' : order.status === 'Processing' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-700'}`}>{failed ? 'Failed' : order.status}</span>; })()}
                      </div>
                      <div className="text-xs text-slate-500 mt-1 truncate">{order.branchName} • {order.deliveryMode} • {order.createdAt}</div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono-tech font-bold text-[#065AA7] text-sm">UGX {order.totalAmountUgx.toLocaleString()}</span>
                      <span className="text-xs font-bold text-[#065AA7]">View</span>
                    </div>
                  </button>
                ))}
                {adminOrders.length === 0 && <div className="p-8 text-center text-sm text-slate-500">No orders yet.</div>}
              </div>
            </div>

            {selectedOrderDetail && (() => {
              const order = adminOrders.find((o) => o.id === selectedOrderDetail.id) || selectedOrderDetail;
              return (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setSelectedOrderDetail(null)}>
                  <div className="absolute inset-0 bg-black/40" />
                  <div className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl p-6 border border-sky-200 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-start justify-between gap-4 mb-4 pb-4 border-b border-sky-100">
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-mono-tech text-xs font-bold px-2.5 py-1 rounded bg-[#065AA7] text-white">{order.reference}</span>
                          <h3 className="font-bold text-lg text-[#0A1E3C]">{order.customerName}</h3>
                        </div>
                        <div className="text-xs text-slate-600 mt-1 space-y-0.5">
                          <div><span className="font-mono-tech">{order.customerPhone}</span>{order.customerEmail && <span className="ml-2 inline-flex items-center gap-1"><Mail className="w-3.5 h-3.5" />{order.customerEmail}</span>}</div>
                          <div>Branch: <strong>{order.branchName}</strong> • <strong>{order.deliveryMode}</strong> • <span className="font-mono-tech">{order.createdAt}</span></div>
                          {(order.dispatchMethod || order.receivedAt) && <div>Dispatch: <strong>{order.dispatchMethod === 'motorcycle' ? 'Motorcycle Delivery' : order.dispatchMethod === 'batch_vehicle' ? 'Batch Delivery by Vehicle' : order.dispatchMethod === 'pickup' ? 'Pickup' : '-'}</strong>{order.deliveryPersonnelContact ? ` • Contact: ${order.deliveryPersonnelContact}` : ''}{order.receivedAt ? ` • Received: ${new Date(order.receivedAt).toLocaleString()}` : ''}</div>}
                          {order.userId && <div className="font-mono-tech text-slate-400">User: {order.userId}</div>}
                        </div>
                      </div>
                      <button type="button" onClick={() => setSelectedOrderDetail(null)} className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 mb-4">
                      {(() => { const failed = order.paymentMethod === 'pesapal' && order.paymentStatus === 'failed'; return failed ? (
                        <div className="px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">Status: Failed (payment failed)</div>
                      ) : (
                        <select value={order.status} onChange={async (e) => { const status = e.target.value as CustomerOrder['status']; try { await api.adminUpdateOrderStatus(order.id, status); } catch {} onUpdateOrderStatus(order.id, status); setAdminOrders((prev) => prev.map((o) => o.id === order.id ? { ...o, status } : o)); notify(`Order ${order.reference} status updated!`); }} className="px-3 py-2 rounded-xl bg-[#F4F7FB] border border-sky-300 text-xs font-bold text-[#065AA7]">
                          <option value="Pending">Status: Pending</option><option value="Processing">Status: Processing</option><option value="Dispatched">Status: Dispatched</option><option value="Completed">Status: Completed</option><option value="Cancelled">Status: Cancelled</option>
                        </select>
                      ); })()}
                      <button type="button" onClick={() => setConfirmDialog({
                        title: 'Delete Order',
                        message: `Delete order ${order.reference}? This cannot be undone.`,
                        confirmLabel: 'Delete Order',
                        onConfirm: async () => { try { await api.adminDeleteOrder(order.id); } catch {} onDeleteOrder(order.id); setAdminOrders((prev) => prev.filter((o) => o.id !== order.id)); setSelectedOrderDetail(null); notify(`Removed order ${order.reference}`); },
                      })} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 text-xs font-bold cursor-pointer"><Trash2 className="w-4 h-4" /> Delete Order</button>
                      <button type="button" disabled={!!reportBusy} onClick={() => handleExportOrder(order, 'download')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer disabled:opacity-60"><Download className="w-4 h-4" /> {reportBusy === `order-${order.id}-download` ? 'Generating...' : 'Download Order Report'}</button>
                      <button type="button" disabled={!!reportBusy} onClick={async () => { try { setReportBusy(`email-${order.id}`); await api.adminSendOrderUpdateEmail(order.id); notify(`Update email sent to ${order.customerEmail || 'customer'}.`); } catch (e: any) { notify(e?.message || 'Failed to send update email.'); } finally { setReportBusy(null); } }} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"><Mail className="w-4 h-4" /> {reportBusy === `email-${order.id}` ? 'Sending...' : 'Save & Send Updates'}</button>
                    </div>

                    <div className="space-y-2 mb-4">
                      {order.items.map((item, idx) => (
                        <div key={idx} className="p-3 rounded-xl bg-[#F4F7FB] border border-sky-100 flex items-center justify-between text-xs gap-3">
                          <div><span className="font-bold text-[#0A1E3C] block">{item.quantity}× {item.productName} ({item.productCode})</span><span className="text-slate-500 font-mono-tech">{item.units} @ UGX {item.unitPriceUgx.toLocaleString()}</span></div>
                          <span className="font-mono-tech font-bold text-[#065AA7] shrink-0">UGX {(item.quantity * item.unitPriceUgx).toLocaleString()}</span>
                        </div>
                      ))}
                    </div>

                    <div className="pt-3 border-t border-sky-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono-tech text-slate-600">Total Tonnage: <strong>{order.totalWeightKg} kg</strong> ({order.totalBags} bags)</span>
                      <span className="font-mono-tech text-base font-bold text-[#065AA7]">Order Total: UGX {order.totalAmountUgx.toLocaleString()}</span>
                    </div>
                    <div className="mt-3 text-xs text-slate-600 space-y-2">
                      <div>
                        Payment: <strong>{order.paymentMethod === 'pesapal' ? 'Mobile Money (Pesapal)' : 'Pay Later / Proforma'}</strong> • Status: <strong>{(order.paymentStatus || 'unpaid').toUpperCase()}</strong>{order.paymentConfirmationCode ? ` • Ref: ${order.paymentConfirmationCode}` : ''}
                      </div>
                      {order.paymentMethod !== 'pesapal' && (
                        <div className="p-3 rounded-xl bg-[#F4F7FB] border border-sky-100 space-y-2">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Update Payment (Pay Later / Proforma)</div>
                          <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr_auto] gap-2 items-end">
                            <label className="text-[11px] font-semibold text-slate-600">Payment Status
                              <select value={paymentForm.status} onChange={(e) => setPaymentForm((f) => ({ ...f, status: e.target.value as any }))} className="mt-1 w-full px-3 py-2 rounded-lg bg-white border border-sky-200 text-xs">
                                <option value="unpaid">Unpaid</option><option value="pending">Pending</option><option value="completed">Completed</option><option value="failed">Failed</option>
                              </select>
                            </label>
                            <label className="text-[11px] font-semibold text-slate-600">Confirmation / Reference (optional)
                              <input value={paymentForm.confirmationCode} onChange={(e) => setPaymentForm((f) => ({ ...f, confirmationCode: e.target.value }))} className="mt-1 w-full px-3 py-2 rounded-lg bg-white border border-sky-200 text-xs" placeholder="Receipt / reference" />
                            </label>
                            <button type="button" onClick={async () => { try { const updated = await api.adminUpdateOrderPayment(order.id, { paymentStatus: paymentForm.status, paymentConfirmationCode: paymentForm.confirmationCode }); setAdminOrders((prev) => prev.map((o) => o.id === order.id ? { ...o, ...updated } : o)); setSelectedOrderDetail((prev) => prev && prev.id === order.id ? { ...prev, ...updated } : prev); notify(`Payment status updated: ${paymentForm.status}`); } catch (e: any) { notify(e?.message || 'Failed to update payment'); } }} className="px-4 py-2 rounded-lg bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer">Save</button>
                          </div>
                        </div>
                      )}
                    </div>

                    {(['Processing', 'Dispatched', 'Completed'].includes(order.status) || !!order.dispatchMethod) && (
                      <div className="mt-4 p-4 rounded-xl border border-sky-200 bg-sky-50/30 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-bold text-[#0A1E3C]">Delivery / Dispatch</h4>
                            <p className="text-[11px] text-slate-500">Set dispatch method, delivery personnel contact, and delivery fee. Customer can confirm receipt and pay delivery fee.</p>
                          </div>
                          {order.receivedAt && <span className="text-[11px] font-bold px-2.5 py-1 rounded-full border bg-green-100 text-green-700 border-green-200">Received {new Date(order.receivedAt).toLocaleString()}</span>}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <label className="text-xs font-semibold text-slate-600">Dispatch Method
                            <select value={deliveryForm.dispatchMethod} onChange={(e) => setDeliveryForm((f) => ({ ...f, dispatchMethod: e.target.value as any }))} className="mt-1 w-full px-3 py-2 rounded-xl bg-white border border-sky-200 text-xs">
                              <option value="">Select method</option>
                              <option value="motorcycle">Motorcycle Delivery</option>
                              <option value="pickup">Pickup</option>
                              <option value="batch_vehicle">Batch Delivery by Vehicle</option>
                            </select>
                          </label>
                          <label className="text-xs font-semibold text-slate-600">Delivery Personnel Contact
                            <input value={deliveryForm.deliveryPersonnelContact} onChange={(e) => setDeliveryForm((f) => ({ ...f, deliveryPersonnelContact: e.target.value }))} className="mt-1 w-full px-3 py-2 rounded-xl bg-white border border-sky-200 text-xs" placeholder="e.g. +256..." />
                          </label>
                          <label className="text-xs font-semibold text-slate-600">Delivery Fee (UGX)
                            <input value={deliveryForm.deliveryFeeUgx} onChange={(e) => setDeliveryForm((f) => ({ ...f, deliveryFeeUgx: e.target.value.replace(/[^\d]/g, '') }))} className="mt-1 w-full px-3 py-2 rounded-xl bg-white border border-sky-200 text-xs font-mono-tech" placeholder="0" />
                          </label>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                          <span>Fee Status: <strong className={`${order.deliveryFeeStatus === 'completed' ? 'text-green-600' : order.deliveryFeeStatus === 'failed' ? 'text-red-600' : 'text-amber-600'}`}>{(order.deliveryFeeStatus || (Number(order.deliveryFeeUgx) > 0 ? 'unpaid' : 'n/a')).toUpperCase()}</strong></span>
                          {order.deliveryFeePaymentMethod && <span>• Method: <strong>{order.deliveryFeePaymentMethod === 'pesapal' ? 'Mobile Money' : 'Cash'}</strong></span>}
                          {order.deliveryFeeConfirmationCode && <span>• Ref: <strong>{order.deliveryFeeConfirmationCode}</strong></span>}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={async () => { try { const updated = await api.adminUpdateOrderDelivery(order.id, { dispatchMethod: deliveryForm.dispatchMethod || undefined, deliveryPersonnelContact: deliveryForm.deliveryPersonnelContact, deliveryFeeUgx: deliveryForm.deliveryFeeUgx === '' ? undefined : Number(deliveryForm.deliveryFeeUgx) }); setAdminOrders((prev) => prev.map((o) => o.id === order.id ? { ...o, ...updated } : o)); setSelectedOrderDetail((prev) => prev && prev.id === order.id ? { ...prev, ...updated } : prev); notify('Delivery details updated.'); } catch (e: any) { notify(e?.message || 'Failed to update delivery details'); } }} className="px-4 py-2 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer">Save Delivery Details</button>
                        </div>
                      </div>
                    )}

                    {order.paymentStatus === 'completed' && (order.cancelledWhilePending === true || (order.refundStatus && order.refundStatus !== 'None')) && (
                      <div className="mt-4 p-4 rounded-xl border border-amber-200 bg-amber-50/40 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-bold text-[#0A1E3C]">Refund Process</h4>
                            <p className="text-[11px] text-slate-500">Track and update refund progress for this cancelled, successfully paid order.</p>
                          </div>
                          <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${(order.refundStatus || 'None') === 'Refunded' ? 'bg-green-100 text-green-700 border-green-200' : (order.refundStatus || 'None') === 'Rejected' ? 'bg-red-100 text-red-700 border-red-200' : 'bg-amber-100 text-amber-700 border-amber-200'}`}>{order.refundStatus || 'None'}</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <label className="text-xs font-semibold text-slate-600">Refund Status
                            <select value={refundForm.status} onChange={(e) => setRefundForm((f) => ({ ...f, status: e.target.value as any }))} className="mt-1 w-full px-3 py-2 rounded-xl bg-white border border-sky-200 text-xs">
                              <option value="Requested">Requested</option><option value="Approved">Approved</option><option value="Processing">Processing</option><option value="Refunded">Refunded</option><option value="Rejected">Rejected</option>
                            </select>
                          </label>
                          <label className="text-xs font-semibold text-slate-600">Refund Amount (UGX)
                            <input value={refundForm.amount} onChange={(e) => setRefundForm((f) => ({ ...f, amount: e.target.value.replace(/[^\d]/g, '') }))} className="mt-1 w-full px-3 py-2 rounded-xl bg-white border border-sky-200 text-xs font-mono-tech" />
                          </label>
                        </div>
                        <label className="block text-xs font-semibold text-slate-600">Reason
                          <input value={refundForm.reason} onChange={(e) => setRefundForm((f) => ({ ...f, reason: e.target.value }))} className="mt-1 w-full px-3 py-2 rounded-xl bg-white border border-sky-200 text-xs" placeholder="Reason for refund/cancellation" />
                        </label>
                        <label className="block text-xs font-semibold text-slate-600">Notes / Progress Update
                          <textarea value={refundForm.notes} onChange={(e) => setRefundForm((f) => ({ ...f, notes: e.target.value }))} rows={2} className="mt-1 w-full px-3 py-2 rounded-xl bg-white border border-sky-200 text-xs" placeholder="Add notes for the customer/admin team" />
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={async () => { try { const updated = await api.adminUpdateOrderRefund(order.id, { refundStatus: refundForm.status, refundAmountUgx: refundForm.amount ? Number(refundForm.amount) : order.totalAmountUgx, refundReason: refundForm.reason, refundNotes: refundForm.notes }); setAdminOrders((prev) => prev.map((o) => o.id === order.id ? { ...o, ...updated } : o)); setSelectedOrderDetail((prev) => prev && prev.id === order.id ? { ...prev, ...updated } : prev); notify(`Refund status updated: ${refundForm.status}`); } catch (e: any) { notify(e?.message || 'Failed to update refund'); } }} className="px-4 py-2 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer">Update Refund</button>
                        </div>
                        {Array.isArray(order.refundHistory) && order.refundHistory.length > 0 && (
                          <div className="pt-2 border-t border-amber-200">
                            <div className="text-[11px] font-bold uppercase text-slate-500 mb-2">Refund History</div>
                            <div className="space-y-1.5 max-h-36 overflow-y-auto">
                              {order.refundHistory.slice().reverse().map((h, i) => (
                                <div key={i} className="text-[11px] p-2 rounded-lg bg-white border border-amber-100 flex flex-wrap justify-between gap-2"><span><strong>{h.status}</strong>{h.note ? ` — ${h.note}` : ''}</span><span className="text-slate-400 font-mono-tech">{h.at ? new Date(h.at).toLocaleString() : ''}</span></div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* ==================== MODULE 4: BRANCHES & MANAGERS CRUD ==================== */}
        {activeModule === 'branches' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-xl font-bold text-[#0A1E3C]">Branches ({branches.length})</h3>
              <button type="button" onClick={() => setIsAddingBranch(true)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer"><Plus className="w-4 h-4" /> Add Branch</button>
            </div>

            {isAddingBranch && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setIsAddingBranch(false)}>
                <div className="absolute inset-0 bg-black/40" />
                <div className="relative w-full max-w-xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl p-6 border border-sky-200 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold text-[#0A1E3C]">Add New Regional Branch</h3>
                    <button type="button" onClick={() => setIsAddingBranch(false)} className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
                  </div>
                  <form onSubmit={handleCreateBranchSubmit} className="space-y-3.5">
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Branch Name *</label><input type="text" required value={newBranchForm.name} onChange={(e) => setNewBranchForm({ ...newBranchForm, name: e.target.value })} placeholder="e.g. Lira Branch" className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Branch Manager Name *</label><input type="text" required value={newBranchForm.manager} onChange={(e) => setNewBranchForm({ ...newBranchForm, manager: e.target.value })} placeholder="e.g. Okello Daniel" className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Manager Phone Number *</label><input type="text" required value={newBranchForm.phone} onChange={(e) => setNewBranchForm({ ...newBranchForm, phone: e.target.value })} placeholder="+256 772 000 000" className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm font-mono-tech" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Branch Email</label><input type="email" value={newBranchForm.email} onChange={(e) => setNewBranchForm({ ...newBranchForm, email: e.target.value })} placeholder="branch@kaffiikafeeds.com" className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Region Corridor</label>
                      <select value={newBranchForm.region} onChange={(e) => setNewBranchForm({ ...newBranchForm, region: e.target.value as Branch['region'] })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm">
                        <option value="Kampala Metro">Kampala Metro</option><option value="Wakiso & Central">Wakiso & Central</option><option value="Mukono & Eastern">Mukono & Eastern</option><option value="Masaka & Western">Masaka & Western</option>
                      </select>
                    </div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">District / Street Area</label><input type="text" value={newBranchForm.districtOrArea} onChange={(e) => setNewBranchForm({ ...newBranchForm, districtOrArea: e.target.value })} placeholder="e.g. Main Street, Town Center" className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <button type="submit" className="w-full py-3 px-4 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white font-bold text-sm cursor-pointer flex items-center justify-center gap-1.5"><Plus className="w-4 h-4" /><span>Add Branch to Network</span></button>
                  </form>
                </div>
              </div>
            )}

            {editingBranch && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setEditingBranch(null)}>
                <div className="absolute inset-0 bg-black/40" />
                <div className="relative w-full max-w-xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl p-6 border border-sky-200 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold text-[#0A1E3C]">Edit Branch: {editingBranch.name}</h3>
                    <button type="button" onClick={() => setEditingBranch(null)} className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
                  </div>
                  <div className="space-y-3.5">
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Branch Name</label><input type="text" value={editingBranch.name} onChange={(e) => setEditingBranch({ ...editingBranch, name: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Manager Name</label><input type="text" value={editingBranch.manager} onChange={(e) => setEditingBranch({ ...editingBranch, manager: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Primary Phone</label><input type="text" value={editingBranch.phones[0] || ''} onChange={(e) => setEditingBranch({ ...editingBranch, phones: [e.target.value, ...editingBranch.phones.slice(1)] })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm font-mono-tech" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Branch Email</label><input type="email" value={editingBranch.email || ''} onChange={(e) => setEditingBranch({ ...editingBranch, email: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Region Corridor</label>
                      <select value={editingBranch.region} onChange={(e) => setEditingBranch({ ...editingBranch, region: e.target.value as Branch['region'] })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm">
                        <option value="Kampala Metro">Kampala Metro</option><option value="Wakiso & Central">Wakiso & Central</option><option value="Mukono & Eastern">Mukono & Eastern</option><option value="Masaka & Western">Masaka & Western</option>
                      </select>
                    </div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">District / Street Area</label><input type="text" value={editingBranch.districtOrArea} onChange={(e) => setEditingBranch({ ...editingBranch, districtOrArea: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                  </div>
                  <div className="mt-5 flex justify-end gap-2">
                    <button type="button" onClick={() => setEditingBranch(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold cursor-pointer">Cancel</button>
                    <button type="button" onClick={() => { onUpdateBranch(editingBranch); notify(`Saved ${editingBranch.name}`); setEditingBranch(null); }} className="px-5 py-2 rounded-xl bg-[#065AA7] text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"><Save className="w-3.5 h-3.5" /> Save Changes</button>
                  </div>
                </div>
              </div>
            )}

            <div className="bg-white p-4 rounded-2xl border border-sky-200">
              <input type="text" value={branchSearch} onChange={(e) => setBranchSearch(e.target.value)} placeholder="Search branches or managers..." className="w-full px-4 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {branches
                .filter((b) => !branchSearch || b.name.toLowerCase().includes(branchSearch.toLowerCase()) || b.manager.toLowerCase().includes(branchSearch.toLowerCase()))
                .map((branch) => (
                  <div key={branch.id} className="bg-white p-4 rounded-2xl border border-sky-200 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono-tech font-bold uppercase px-2 py-0.5 rounded bg-[#E6EFF8] text-[#065AA7]">{branch.region}</span>
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => setEditingBranch({ ...branch, phones: [...(branch.phones || [])] })} className="p-1.5 rounded-lg bg-sky-50 hover:bg-[#065AA7] hover:text-white text-[#065AA7] cursor-pointer" title="Edit"><Edit3 className="w-4 h-4" /></button>
                          {!branch.isHeadquarters && <button type="button" onClick={() => setConfirmDialog({
                            title: 'Delete Branch',
                            message: `Delete "${branch.name}"? This cannot be undone.`,
                            confirmLabel: 'Delete Branch',
                            onConfirm: () => { onDeleteBranch(branch.id); notify(`Removed ${branch.name}`); },
                          })} className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 cursor-pointer" title="Delete"><Trash2 className="w-4 h-4" /></button>}
                        </div>
                      </div>
                      <h4 className="font-bold text-base text-[#0A1E3C] mt-2">{branch.name}</h4>
                      <div className="mt-2 space-y-1 text-xs text-slate-600">
                        <div><span className="font-bold text-slate-400 uppercase text-[10px]">Manager: </span>{branch.manager}</div>
                        <div><span className="font-bold text-slate-400 uppercase text-[10px]">Phone: </span><span className="font-mono-tech text-[#065AA7]">{branch.phones[0] || '—'}</span></div>
                        <div><span className="font-bold text-slate-400 uppercase text-[10px]">Email: </span><span className="text-[#065AA7] break-all">{branch.email || '—'}</span></div>
                        <div><span className="font-bold text-slate-400 uppercase text-[10px]">Area: </span>{branch.districtOrArea}</div>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* ==================== MODULE 5: BLOGS & TRAININGS PUBLISHER ==================== */}
        {activeModule === 'blogs' && (
          <>
            {editingBlog && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setEditingBlog(null)}>
                <div className="absolute inset-0 bg-black/40" />
                <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl p-6 border border-sky-200 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold text-[#0A1E3C]">Edit Blog Post</h3>
                    <button type="button" onClick={() => setEditingBlog(null)} className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2"><label className="block text-xs font-bold text-slate-600 mb-1">Title</label><input value={editingBlog.title} onChange={(e)=>setEditingBlog({...editingBlog, title:e.target.value})} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Category</label><input value={editingBlog.category} onChange={(e)=>setEditingBlog({...editingBlog, category:e.target.value})} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Venue / Date Info</label><input value={editingBlog.location || ''} onChange={(e)=>setEditingBlog({...editingBlog, location:e.target.value})} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div className="sm:col-span-2"><label className="block text-xs font-bold text-slate-600 mb-1">Summary</label><input value={editingBlog.summary} onChange={(e)=>setEditingBlog({...editingBlog, summary:e.target.value})} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-600 mb-1">Cover Image</label>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer">
                          <Upload className="w-4 h-4" /> Upload Image
                          <input type="file" accept="image/*" className="hidden" onChange={async (e)=>{const f=e.target.files?.[0]; if(f){ try{ setEditingBlog({...editingBlog, imageUrl: await uploadFile(f,'blogs')}); } catch(err:any){ notify(err.message||'Upload failed'); } } e.target.value=''; }} />
                        </label>
                        {editingBlog.imageUrl && <button type="button" onClick={()=>setEditingBlog({...editingBlog, imageUrl:''})} className="px-3 py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold cursor-pointer">Remove</button>}
                      </div>
                      {editingBlog.imageUrl ? <img src={editingBlog.imageUrl} alt="" className="mt-3 w-full max-w-[220px] h-28 rounded-xl object-cover border border-sky-200" /> : <div className="mt-3 w-full max-w-[220px] h-28 rounded-xl border-2 border-dashed border-sky-200 bg-[#F4F7FB] flex items-center justify-center text-[11px] text-slate-400">No image</div>}
                    </div>
                    <div className="sm:col-span-2"><label className="block text-xs font-bold text-slate-600 mb-1">Video URL (optional)</label><input value={editingBlog.videoUrl || ''} onChange={(e)=>setEditingBlog({...editingBlog, videoUrl:e.target.value})} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" placeholder="https://..." /></div>
                    <div className="sm:col-span-2"><label className="block text-xs font-bold text-slate-600 mb-1">Link URL (optional)</label><input value={editingBlog.linkUrl || ''} onChange={(e)=>setEditingBlog({...editingBlog, linkUrl:e.target.value})} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" placeholder="https://..." /></div>
                    <div className="sm:col-span-2"><label className="block text-xs font-bold text-slate-600 mb-1">Link Button Label (optional)</label><input value={editingBlog.linkLabel || ''} onChange={(e)=>setEditingBlog({...editingBlog, linkLabel:e.target.value})} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" placeholder="Read more" /></div>
                    <div className="sm:col-span-2"><label className="block text-xs font-bold text-slate-600 mb-1">Content (one paragraph per line)</label><textarea rows={5} value={(editingBlog.content || []).join('\n')} onChange={(e)=>setEditingBlog({...editingBlog, content:e.target.value.split('\n').filter(l=>l.trim().length>0)})} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                  </div>
                  <div className="mt-5 flex justify-end gap-2">
                    <button type="button" onClick={() => setEditingBlog(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold cursor-pointer">Cancel</button>
                    <button type="button" onClick={() => { if (!editingBlog.title.trim()) return; onUpdateBlog(editingBlog); notify(`Saved ${editingBlog.title}`); setEditingBlog(null); }} className="px-5 py-2 rounded-xl bg-[#065AA7] text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"><Save className="w-3.5 h-3.5" /> Save Changes</button>
                  </div>
                </div>
              </div>
            )}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-xl font-bold text-[#0A1E3C]">News & Blogs ({blogs.length})</h3>
              <button type="button" onClick={() => setIsAddingBlog(true)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer"><Plus className="w-4 h-4" /> Add Blog Post</button>
            </div>
            {isAddingBlog && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setIsAddingBlog(false)}>
                <div className="absolute inset-0 bg-black/40" />
                <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl p-6 border border-sky-200 shadow-2xl" onClick={(e)=>e.stopPropagation()}>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold text-[#0A1E3C]">Publish New Blog Post</h3>
                    <button type="button" onClick={() => setIsAddingBlog(false)} className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
                  </div>
                  <form onSubmit={handleCreateBlogSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Post / Training Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={newBlogForm.title}
                    onChange={(e) =>
                      setNewBlogForm({ ...newBlogForm, title: e.target.value })
                    }
                    placeholder="e.g. Poultry & Piggery Training in Masaka"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    value={newBlogForm.category}
                    onChange={(e) =>
                      setNewBlogForm({
                        ...newBlogForm,
                        category: e.target.value,
                      })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Venue / Date Info (Optional)
                  </label>
                  <input
                    type="text"
                    value={newBlogForm.location}
                    onChange={(e) =>
                      setNewBlogForm({
                        ...newBlogForm,
                        location: e.target.value,
                      })
                    }
                    placeholder="e.g. Masaka Town Hall • 9:00 AM"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Cover Image</label>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer">
                      <Upload className="w-4 h-4" /> Upload Image
                      <input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { setNewBlogForm({ ...newBlogForm, imageUrl: await uploadFile(f, 'blogs') }); } catch (err: any) { notify(err.message || 'Upload failed'); } } e.target.value=''; }} />
                    </label>
                    {newBlogForm.imageUrl && <button type="button" onClick={() => setNewBlogForm({ ...newBlogForm, imageUrl: '' })} className="px-3 py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold cursor-pointer">Remove</button>}
                  </div>
                  {newBlogForm.imageUrl ? <img src={newBlogForm.imageUrl} alt="" className="mt-3 w-full max-w-[220px] h-28 rounded-xl object-cover border border-sky-200" /> : <div className="mt-3 w-full max-w-[220px] h-28 rounded-xl border-2 border-dashed border-sky-200 bg-[#F4F7FB] flex items-center justify-center text-[11px] text-slate-400">No image uploaded</div>}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Video (upload or URL, optional)</label>
                  <input type="file" accept="video/*" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { setNewBlogForm({ ...newBlogForm, videoUrl: await uploadFile(f, 'blogs/videos') }); } catch (err: any) { notify(err.message || 'Upload failed'); } } }} className="w-full text-xs mb-2" />
                  <div className="flex gap-2"><input type="text" value={newBlogForm.videoUrl} onChange={(e) => setNewBlogForm({ ...newBlogForm, videoUrl: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" placeholder="Video URL (mp4/webm)" /><button type="button" onClick={() => setNewBlogForm({ ...newBlogForm, videoUrl: '' })} className="px-3 rounded-xl bg-red-50 text-red-600 text-xs font-bold cursor-pointer">Clear</button></div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Link URL (optional)</label>
                  <input type="text" value={newBlogForm.linkUrl} onChange={(e) => setNewBlogForm({ ...newBlogForm, linkUrl: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" placeholder="https://..." />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Link Button Label (optional)</label>
                  <input type="text" value={newBlogForm.linkLabel} onChange={(e) => setNewBlogForm({ ...newBlogForm, linkLabel: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" placeholder="Read more" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Short Summary *
                  </label>
                  <input
                    type="text"
                    required
                    value={newBlogForm.summary}
                    onChange={(e) =>
                      setNewBlogForm({
                        ...newBlogForm,
                        summary: e.target.value,
                      })
                    }
                    placeholder="Brief announcement summary..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Full Article Content *
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={newBlogForm.content}
                    onChange={(e) =>
                      setNewBlogForm({
                        ...newBlogForm,
                        content: e.target.value,
                      })
                    }
                    placeholder="Write details about the training or promotion..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm"
                  />
                </div>

                <button type="submit" className="w-full py-3 px-4 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white font-bold text-sm cursor-pointer">Publish Post to Website</button>
                  </form>
                </div>
              </div>
            )}
            <div className="space-y-4">
              {blogs.map((post) => (
                <div
                  key={post.id}
                  className="bg-white p-5 rounded-2xl border border-sky-200 flex items-start justify-between gap-4"
                >
                  <div className="flex items-start gap-4">
                    <img
                      src={post.imageUrl}
                      alt={post.title}
                      className="w-20 h-20 rounded-xl object-cover border border-sky-200 shrink-0"
                    />
                    <div>
                      <span className="text-[10px] font-mono-tech font-bold uppercase px-2 py-0.5 rounded bg-[#E6EFF8] text-[#065AA7]">
                        {post.category} • {post.date}
                      </span>
                      <h4 className="font-bold text-base text-[#0A1E3C] mt-1">
                        {post.title}
                      </h4>
                      <p className="text-xs text-slate-600 mt-1">
                        {post.summary}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button type="button" onClick={() => setEditingBlog({ ...post, contacts: [...(post.contacts || [])], content: [...(post.content || [])] })} className="p-2 rounded-lg bg-sky-50 hover:bg-[#065AA7] hover:text-white text-[#065AA7] cursor-pointer" title="Edit"><Edit3 className="w-4 h-4" /></button>
                    <button type="button" onClick={() => setConfirmDialog({
                      title: 'Delete Blog Post',
                      message: `Delete "${post.title}"? This cannot be undone.`,
                      confirmLabel: 'Delete Post',
                      onConfirm: () => { onDeleteBlog(post.id); notify(`Deleted blog post: ${post.title}`); },
                    })} className="p-2 rounded-lg bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 cursor-pointer" title="Delete"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
          </>
        )}

        {/* ==================== MODULE 5B: PHOTO GALLERY MANAGER ==================== */}
        {activeModule === 'gallery' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-xl font-bold text-[#0A1E3C]">Photo Gallery ({gallery.length})</h3>
                <p className="text-xs text-slate-500 mt-0.5">Add photos with a title, description and activity. Published photos appear on the Blogs &amp; Media page.</p>
              </div>
              <button type="button" onClick={() => setIsAddingGallery(true)} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer shrink-0">
                <Plus className="w-4 h-4" /> Add Gallery Photo
              </button>
            </div>

            {isAddingGallery && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setIsAddingGallery(false)}>
                <div className="absolute inset-0 bg-black/40" />
                <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl p-6 border border-sky-200 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold text-[#0A1E3C]">Add Gallery Photo</h3>
                    <button type="button" onClick={() => setIsAddingGallery(false)} className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
                  </div>
                  <form onSubmit={handleCreateGallerySubmit} className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Photo *</label>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer">
                          <Upload className="w-4 h-4" /> {galleryUploadBusy ? 'Uploading...' : 'Upload Photo'}
                          <input type="file" accept="image/*" className="hidden" disabled={galleryUploadBusy} onChange={async (e) => { const f = e.target.files?.[0]; if (f) await handleGalleryUpload(f, 'new'); e.target.value = ''; }} />
                        </label>
                        {newGalleryForm.url && <button type="button" onClick={() => setNewGalleryForm({ ...newGalleryForm, url: '' })} className="px-3 py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold cursor-pointer">Remove</button>}
                      </div>
                      {newGalleryForm.url ? (
                        <img src={newGalleryForm.url} alt="" className="mt-3 w-full max-w-sm h-40 rounded-xl object-cover border border-sky-200" />
                      ) : (
                        <div className="mt-3 w-full max-w-sm h-40 rounded-xl border-2 border-dashed border-sky-200 bg-[#F4F7FB] flex items-center justify-center text-[11px] text-slate-400">No photo uploaded yet</div>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Title *</label>
                      <input type="text" required value={newGalleryForm.title} onChange={(e) => setNewGalleryForm({ ...newGalleryForm, title: e.target.value })} placeholder="e.g. Farmer Training Session in Masaka" className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Activity *</label>
                      <input type="text" required value={newGalleryForm.activity} onChange={(e) => setNewGalleryForm({ ...newGalleryForm, activity: e.target.value })} placeholder="e.g. Farmer Training, Field Support, Distribution" className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Description</label>
                      <textarea rows={3} value={newGalleryForm.description} onChange={(e) => setNewGalleryForm({ ...newGalleryForm, description: e.target.value })} placeholder="Describe what is happening in this photo..." className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <button type="button" onClick={() => setIsAddingGallery(false)} className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer">Cancel</button>
                      <button type="submit" disabled={galleryUploadBusy} className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#065AA7] hover:bg-[#044685] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"><Save className="w-3.5 h-3.5" /> Publish Photo</button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {editingGallery && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setEditingGallery(null)}>
                <div className="absolute inset-0 bg-black/40" />
                <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl p-6 border border-sky-200 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold text-[#0A1E3C]">Edit Gallery Photo</h3>
                    <button type="button" onClick={() => setEditingGallery(null)} className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
                  </div>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Photo *</label>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer">
                          <Upload className="w-4 h-4" /> {galleryUploadBusy ? 'Uploading...' : 'Replace Photo'}
                          <input type="file" accept="image/*" className="hidden" disabled={galleryUploadBusy} onChange={async (e) => { const f = e.target.files?.[0]; if (f) await handleGalleryUpload(f, 'edit'); e.target.value = ''; }} />
                        </label>
                        {editingGallery.url && <button type="button" onClick={() => setEditingGallery({ ...editingGallery, url: '' })} className="px-3 py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold cursor-pointer">Remove</button>}
                      </div>
                      {editingGallery.url ? (
                        <img src={editingGallery.url} alt="" className="mt-3 w-full max-w-sm h-40 rounded-xl object-cover border border-sky-200" />
                      ) : (
                        <div className="mt-3 w-full max-w-sm h-40 rounded-xl border-2 border-dashed border-sky-200 bg-[#F4F7FB] flex items-center justify-center text-[11px] text-slate-400">No photo selected</div>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Title *</label>
                      <input type="text" value={editingGallery.title} onChange={(e) => setEditingGallery({ ...editingGallery, title: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Activity *</label>
                      <input type="text" value={editingGallery.activity || editingGallery.category || ''} onChange={(e) => setEditingGallery({ ...editingGallery, activity: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Description</label>
                      <textarea rows={3} value={editingGallery.description || ''} onChange={(e) => setEditingGallery({ ...editingGallery, description: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
                    </div>
                  </div>
                  <div className="mt-5 flex justify-end gap-2">
                    <button type="button" onClick={() => setEditingGallery(null)} className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer">Cancel</button>
                    <button type="button" onClick={() => {
                      if (!editingGallery.url) { notify('Please upload a photo first.'); return; }
                      if (!editingGallery.title.trim()) { notify('Title is required.'); return; }
                      const activity = (editingGallery.activity || editingGallery.category || '').trim() || 'Gallery';
                      onUpdateGalleryItem({ ...editingGallery, title: editingGallery.title.trim(), activity, description: (editingGallery.description || '').trim() });
                      notify(`Saved ${editingGallery.title.trim()}`);
                      setEditingGallery(null);
                    }} className="px-5 py-2.5 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"><Save className="w-3.5 h-3.5" /> Save Changes</button>
                  </div>
                </div>
              </div>
            )}

            {gallery.length === 0 ? (
              <div className="bg-white rounded-2xl border border-sky-200 p-10 text-center text-sm text-slate-500">
                No gallery photos yet. Click &ldquo;Add Gallery Photo&rdquo; to publish the first one.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {gallery.map((item) => {
                  const activity = item.activity || item.category || 'Gallery';
                  return (
                    <div key={item.id} className="bg-white rounded-2xl border border-sky-200 overflow-hidden shadow-2xs flex flex-col">
                      <div className="relative h-44 bg-slate-100">
                        <img src={item.url} alt={item.title} className="w-full h-full object-cover" />
                        <span className="absolute top-2.5 left-2.5 text-[10px] font-mono-tech font-bold uppercase px-2 py-1 rounded bg-[#F59E0B] text-[#061A36]">{activity}</span>
                      </div>
                      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                        <div>
                          <h4 className="font-bold text-sm text-[#0A1E3C]">{item.title}</h4>
                          <p className="text-xs text-slate-500 mt-1 leading-relaxed">{item.description || 'No description added.'}</p>
                        </div>
                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-sky-100">
                          <button type="button" onClick={() => setEditingGallery({ ...item, activity, description: item.description || '' })} className="p-2 rounded-lg bg-sky-50 hover:bg-[#065AA7] hover:text-white text-[#065AA7] cursor-pointer" title="Edit"><Edit3 className="w-4 h-4" /></button>
                          <button type="button" onClick={() => setConfirmDialog({
                            title: 'Delete Gallery Photo',
                            message: `Delete "${item.title}"? This cannot be undone.`,
                            confirmLabel: 'Delete Photo',
                            onConfirm: () => { onDeleteGalleryItem(item.id); notify(`Deleted gallery photo: ${item.title}`); },
                          })} className="p-2 rounded-lg bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 cursor-pointer" title="Delete"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeModule === 'team' && (
          <div className="space-y-6">
            {editingTeam && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setEditingTeam(null)}>
                <div className="absolute inset-0 bg-black/40" />
                <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl p-6 border border-sky-200 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold text-[#0A1E3C]">Edit Team Member</h3>
                    <button type="button" onClick={() => setEditingTeam(null)} className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Full Name</label><input value={editingTeam.name} onChange={(e)=>setEditingTeam({...editingTeam, name:e.target.value})} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Role / Title</label><input value={editingTeam.role} onChange={(e)=>setEditingTeam({...editingTeam, role:e.target.value})} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Email</label><input value={editingTeam.email} onChange={(e)=>setEditingTeam({...editingTeam, email:e.target.value})} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Phone</label><input value={editingTeam.phones?.[0] || ''} onChange={(e)=>setEditingTeam({...editingTeam, phones:[e.target.value].filter(Boolean)})} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm font-mono-tech" /></div>
                    <div><label className="block text-xs font-bold text-slate-600 mb-1">Department</label>
                      <select value={editingTeam.department} onChange={(e)=>setEditingTeam({...editingTeam, department:e.target.value as TeamMember['department']})} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm">
                        <option>Executive Leadership</option><option>Commercial & Operations</option><option>Regional Sales Management</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2"><label className="block text-xs font-bold text-slate-600 mb-1">Bio</label><textarea value={editingTeam.bio} onChange={(e)=>setEditingTeam({...editingTeam, bio:e.target.value})} rows={3} className="w-full px-3.5 py-2 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" /></div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-600 mb-1">Photo</label>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer">
                          <Upload className="w-4 h-4" /> Upload Photo
                          <input type="file" accept="image/*" className="hidden" onChange={async (e)=>{const f=e.target.files?.[0]; if(f){ try{ setEditingTeam({...editingTeam, photoUrl: await uploadFile(f,'team')}); } catch(err:any){ notify(err.message||'Upload failed'); } } e.target.value=''; }} />
                        </label>
                        {editingTeam.photoUrl && <button type="button" onClick={()=>setEditingTeam({...editingTeam, photoUrl:''})} className="px-3 py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold cursor-pointer">Remove</button>}
                      </div>
                      {editingTeam.photoUrl ? <img src={editingTeam.photoUrl} alt="" className="mt-3 w-20 h-20 rounded-xl object-cover border border-sky-200" /> : <div className="mt-3 w-20 h-20 rounded-xl border-2 border-dashed border-sky-200 bg-[#F4F7FB] flex items-center justify-center text-[10px] text-slate-400">No photo</div>}
                    </div>
                  </div>
                  <div className="mt-5 flex justify-end gap-2">
                    <button type="button" onClick={() => setEditingTeam(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold cursor-pointer">Cancel</button>
                    <button type="button" onClick={() => { if (!editingTeam.name.trim()) return; onUpdateTeamMember({ ...editingTeam, phones: (editingTeam.phones || []).filter(Boolean) }); notify(`Saved ${editingTeam.name}`); setEditingTeam(null); }} className="px-5 py-2 rounded-xl bg-[#065AA7] text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"><Save className="w-3.5 h-3.5" /> Save Changes</button>
                  </div>
                </div>
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-xl font-bold text-[#0A1E3C]">Team Members ({team.length})</h3>
              <button type="button" onClick={() => setIsAddingTeam(true)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer"><Plus className="w-4 h-4" /> Add Team Member</button>
            </div>

            {isAddingTeam && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setIsAddingTeam(false)}>
                <div className="absolute inset-0 bg-black/40" />
                <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl p-6 border border-sky-200 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold text-[#0A1E3C]">Add Team Member / Manager</h3>
                    <button type="button" onClick={() => setIsAddingTeam(false)} className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
                  </div>
                  <form onSubmit={(e) => {
                    e.preventDefault();
                    if (!newTeamForm.name.trim()) return;
                    onAddTeamMember({
                      id: `team-${Date.now()}`, name: newTeamForm.name.trim(), role: newTeamForm.role.trim() || 'Manager',
                      email: newTeamForm.email.trim(), phones: [newTeamForm.phone.trim()].filter(Boolean),
                      department: newTeamForm.department, bio: newTeamForm.bio.trim(), photoUrl: newTeamForm.photoUrl.trim() || KAFFIIKA_ASSETS.accountIcon,
                    });
                    setNewTeamForm({ name: '', role: '', email: '', phone: '+256 ', department: 'Regional Sales Management', bio: '', photoUrl: '' });
                    notify('Team member added.');
                    setIsAddingTeam(false);
                  }} className="space-y-3">
                    <input value={newTeamForm.name} onChange={(e)=>setNewTeamForm({...newTeamForm,name:e.target.value})} placeholder="Full name *" required className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
                    <input value={newTeamForm.role} onChange={(e)=>setNewTeamForm({...newTeamForm,role:e.target.value})} placeholder="Role / Title" className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
                    <input value={newTeamForm.email} onChange={(e)=>setNewTeamForm({...newTeamForm,email:e.target.value})} placeholder="Email" className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
                    <input value={newTeamForm.phone} onChange={(e)=>setNewTeamForm({...newTeamForm,phone:e.target.value})} placeholder="Phone" className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm font-mono-tech" />
                    <select value={newTeamForm.department} onChange={(e)=>setNewTeamForm({...newTeamForm,department:e.target.value as TeamMember['department']})} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm">
                      <option>Executive Leadership</option><option>Commercial & Operations</option><option>Regional Sales Management</option>
                    </select>
                    <textarea value={newTeamForm.bio} onChange={(e)=>setNewTeamForm({...newTeamForm,bio:e.target.value})} placeholder="Bio" rows={3} className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Photo</label>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer">
                          <Upload className="w-4 h-4" /> Upload Photo
                          <input type="file" accept="image/*" className="hidden" onChange={async (e)=>{const f=e.target.files?.[0]; if(f) { try { setNewTeamForm({...newTeamForm, photoUrl: await uploadFile(f, 'team')}); } catch (err: any) { notify(err.message || 'Upload failed'); } } e.target.value=''; }} />
                        </label>
                        {newTeamForm.photoUrl && <button type="button" onClick={()=>setNewTeamForm({...newTeamForm,photoUrl:''})} className="px-3 py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold cursor-pointer">Remove</button>}
                      </div>
                      {newTeamForm.photoUrl ? <img src={newTeamForm.photoUrl} alt="" className="mt-3 w-20 h-20 rounded-xl object-cover border border-sky-200" /> : <div className="mt-3 w-20 h-20 rounded-xl border-2 border-dashed border-sky-200 bg-[#F4F7FB] flex items-center justify-center text-[10px] text-slate-400">No photo</div>}
                    </div>
                    <button type="submit" className="w-full py-3 px-4 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white font-bold text-sm cursor-pointer">Add Team Member</button>
                  </form>
                </div>
              </div>
            )}

            <div className="space-y-4">
              {team.map((m) => (
                <div key={m.id} className="bg-white p-5 rounded-2xl border border-sky-200 flex items-start justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <img src={m.photoUrl} alt={m.name} className="w-16 h-16 rounded-xl object-cover border border-sky-200 bg-slate-100" />
                    <div>
                      <div className="font-bold text-[#0A1E3C]">{m.name}</div>
                      <div className="text-xs text-[#065AA7] font-semibold">{m.role} • {m.department}</div>
                      <div className="text-xs text-slate-500 mt-1">{m.email} {m.phones?.[0] ? `• ${m.phones[0]}` : ''}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button type="button" onClick={() => setEditingTeam({ ...m, phones: [...(m.phones || [])] })} className="p-2 rounded-lg bg-sky-50 hover:bg-[#065AA7] hover:text-white text-[#065AA7] cursor-pointer" title="Edit"><Edit3 className="w-4 h-4" /></button>
                    <button type="button" onClick={() => setConfirmDialog({
                      title: 'Delete Team Member',
                      message: `Delete "${m.name}"? This cannot be undone.`,
                      confirmLabel: 'Delete Member',
                      onConfirm: () => { onDeleteTeamMember(m.id); notify(`Deleted ${m.name}`); },
                    })} className="p-2 rounded-lg bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 cursor-pointer" title="Delete"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeModule === 'users' && (
          <div className="space-y-4">
            <div className="bg-white p-5 rounded-2xl border border-sky-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xl font-bold text-[#0A1E3C]">Registered Users ({users.length})</h3>
                <p className="text-xs text-slate-500">Accounts that signed up/sign in on the website. Select a user to view details or manage admin role.</p>
              </div>
              <button type="button" onClick={refreshAdminData} className="px-4 py-2 rounded-xl bg-[#E6EFF8] hover:bg-sky-100 text-[#065AA7] text-xs font-bold cursor-pointer">Refresh</button>
            </div>

            {users.length === 0 ? (
              <div className="bg-white p-8 rounded-2xl border border-sky-200 text-center text-slate-500 text-sm">No registered users yet.</div>
            ) : (
              <div className="bg-white rounded-2xl border border-sky-200 overflow-hidden">
                <div className="divide-y divide-sky-100">
                  {users.map((u: any) => {
                    const userOrders = adminOrders.filter((o) => o.userId === u.id || (o.customerEmail && u.email && o.customerEmail.toLowerCase() === String(u.email).toLowerCase()));
                    const roleLabel = (String(u.email||'').toLowerCase()==='brownjh18@gmail.com' || u.role === 'superadmin') ? 'SUPER ADMIN' : String(u.role || 'user').toUpperCase();
                    return (
                      <button key={u.id || u.email} type="button" onClick={() => setSelectedUserDetail(u)} className="w-full text-left p-4 hover:bg-[#F4F7FB] flex items-center justify-between gap-4 cursor-pointer">
                        <div className="flex items-center gap-3 min-w-0">
                          {u.photoUrl ? <img src={u.photoUrl} alt="" className="w-10 h-10 rounded-xl object-cover border border-sky-200 bg-slate-100" /> : <div className="w-10 h-10 rounded-xl bg-[#E6EFF8] border border-sky-200 flex items-center justify-center text-[#065AA7]"><User className="w-5 h-5" /></div>}
                          <div className="min-w-0">
                            <div className="font-bold text-[#0A1E3C] truncate">{u.name || 'Unnamed User'}</div>
                            <div className="text-xs text-slate-500 truncate">{u.email}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`hidden sm:inline text-[10px] font-mono-tech font-bold px-2 py-0.5 rounded-full ${roleLabel === 'SUPER ADMIN' || roleLabel === 'ADMIN' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>{roleLabel}</span>
                          <span className="text-[11px] text-slate-500 font-mono-tech">{userOrders.length} orders</span>
                          <span className="text-xs font-bold text-[#065AA7]">View</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {selectedUserDetail && (() => {
              const u = users.find((x: any) => x.id === selectedUserDetail.id) || selectedUserDetail;
              const userOrders = adminOrders.filter((o) => o.userId === u.id || (o.customerEmail && u.email && o.customerEmail.toLowerCase() === String(u.email).toLowerCase()));
              const isSA = String(u.email||'').toLowerCase()==='brownjh18@gmail.com' || u.role === 'superadmin';
              const isAdminRole = u.role === 'admin' || isSA;
              return (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setSelectedUserDetail(null)}>
                  <div className="absolute inset-0 bg-black/40" />
                  <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl p-6 border border-sky-200 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-start justify-between gap-4 mb-4">
                      <div className="flex items-center gap-4 min-w-0">
                        {u.photoUrl ? <img src={u.photoUrl} alt="" className="w-14 h-14 rounded-xl object-cover border border-sky-200" /> : <div className="w-14 h-14 rounded-xl bg-[#E6EFF8] border border-sky-200 flex items-center justify-center text-[#065AA7]"><User className="w-6 h-6" /></div>}
                        <div className="min-w-0">
                          <h3 className="text-lg font-bold text-[#0A1E3C] truncate">{u.name || 'Unnamed User'}</h3>
                          <div className="text-xs text-slate-500 truncate">{u.email}</div>
                          <div className="flex flex-wrap gap-1.5 mt-1">
                            <span className={`text-[10px] font-mono-tech font-bold px-2 py-0.5 rounded-full ${u.verified ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>{u.verified ? 'VERIFIED' : 'UNVERIFIED'}</span>
                            <span className="text-[10px] font-mono-tech font-bold px-2 py-0.5 rounded-full bg-sky-100 text-[#065AA7]">{String(u.provider || 'email').toUpperCase()}</span>
                            <span className={`text-[10px] font-mono-tech font-bold px-2 py-0.5 rounded-full ${isAdminRole ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>{isSA ? 'SUPER ADMIN' : String(u.role || 'user').toUpperCase()}</span>
                          </div>
                        </div>
                      </div>
                      <button type="button" onClick={() => setSelectedUserDetail(null)} className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"><X className="w-4 h-4" /></button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 text-xs">
                      {!isAdminRole && <div className="p-3 rounded-xl bg-[#F4F7FB] border border-sky-100"><div className="text-slate-400 font-bold uppercase text-[10px]">Orders</div><div className="font-mono-tech font-bold text-[#065AA7] text-lg">{userOrders.length}</div></div>}
                      {!isAdminRole && <div className="p-3 rounded-xl bg-[#F4F7FB] border border-sky-100 col-span-1 sm:col-span-2"><div className="text-slate-400 font-bold uppercase text-[10px]">Total Spend</div><div className="font-mono-tech font-bold text-[#0A1E3C] text-lg">UGX {userOrders.reduce((s,o)=>s+o.totalAmountUgx,0).toLocaleString()}</div></div>}
                      <div className="p-3 rounded-xl bg-[#F4F7FB] border border-sky-100"><div className="text-slate-400 font-bold uppercase text-[10px]">User ID</div><div className="font-mono-tech text-[11px] text-slate-600 break-all">{u.id || '—'}</div></div>
                    </div>

                    <div className="flex flex-wrap gap-2 mb-4">
                      {isSuper && !isSA && u.id !== adminUser?.id && (
                        <button type="button" onClick={async () => { const nextRole = isAdminRole ? 'user' : 'admin'; try { await api.adminUpdateUserRole(u.id, nextRole); notify(`${nextRole === 'admin' ? 'Appointed' : 'Removed'} admin: ${u.email}`); await refreshAdminData(); } catch (e: any) { notify(e.message || 'Failed to update role'); } }} className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${isAdminRole ? 'bg-amber-50 hover:bg-amber-500 hover:text-white text-amber-700' : 'bg-[#065AA7] hover:bg-[#044685] text-white'}`}>
                          {isAdminRole ? 'Remove Admin Role' : 'Make Admin'}
                        </button>
                      )}
                      <button type="button" onClick={() => setConfirmDialog({
                        title: 'Delete User',
                        message: `Delete user ${u.email}? This cannot be undone.`,
                        confirmLabel: 'Delete User',
                        onConfirm: async () => { try { await api.adminDelete('users', u.id); notify('User deleted.'); setSelectedUserDetail(null); await refreshAdminData(); } catch (e: any) { notify(e.message || 'Failed to delete user'); } },
                      })} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-600 text-xs font-bold cursor-pointer"><Trash2 className="w-4 h-4" /> Delete User</button>
                    </div>

                    {!isAdminRole && (
                      <div>
                        <div className="text-xs font-bold text-slate-600 mb-2">Order History</div>
                        {userOrders.length === 0 ? <div className="text-xs text-slate-400">No orders placed by this user yet.</div> : (
                          <div className="space-y-2">
                            {userOrders.map((o) => (
                              <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#F4F7FB] border border-sky-100 text-xs">
                                <div><span className="font-mono-tech font-bold text-[#065AA7]">{o.reference}</span><span className="text-slate-500 ml-2">{o.createdAt}</span><div className="text-slate-600 mt-0.5">{o.totalBags} bags • {o.branchName}</div></div>
                                <div className="flex items-center gap-2"><span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${o.status === 'Completed' ? 'bg-green-100 text-green-700' : o.status === 'Dispatched' ? 'bg-blue-100 text-blue-700' : o.status === 'Processing' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-700'}`}>{o.status}</span><span className="font-mono-tech font-bold text-[#0A1E3C]">UGX {o.totalAmountUgx.toLocaleString()}</span></div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {activeModule === 'email' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-bold text-[#0A1E3C]">Email Updates</h3>
                <p className="text-xs text-slate-500 mt-1">Send product, price, blog and announcement updates from kaffiikanimalfeeds@gmail.com. Order, transaction, status and verification emails are sent automatically.</p>
              </div>
              <button type="button" onClick={() => refreshEmailOverview()} disabled={emailOverviewLoading} className="px-4 py-2 rounded-xl bg-[#E6EFF8] hover:bg-sky-100 text-[#065AA7] text-xs font-bold cursor-pointer disabled:opacity-60">{emailOverviewLoading ? 'Refreshing...' : 'Refresh'}</button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className={`p-4 rounded-2xl border ${emailOverview?.config?.configured ? 'bg-green-50 border-green-200' : 'bg-amber-50 border-amber-200'}`}>
                <div className="flex items-center gap-2 text-sm font-bold">
                  {emailOverview?.config?.configured ? <CheckCircle2 className="w-4 h-4 text-green-600" /> : <AlertTriangle className="w-4 h-4 text-amber-600" />}
                  <span className={emailOverview?.config?.configured ? 'text-green-800' : 'text-amber-800'}>{emailOverview?.config?.configured ? 'Email sending is connected' : 'Email sending is not configured yet'}</span>
                </div>
                {emailOverview?.config?.configured ? (
                  <div className="text-xs text-green-900/80 mt-2 space-y-1 leading-relaxed">
                    <div>Sender: <strong>{emailOverview.config.from}</strong></div>
                    <div>SMTP: {emailOverview.config.host}:{emailOverview.config.port} ({emailOverview.config.secure ? 'SSL/TLS' : 'STARTTLS'}) • Login: {emailOverview.config.user}</div>
                    <div>Website link: {emailOverview.config.frontendUrl || 'not set'}</div>
                  </div>
                ) : (
                  <div className="text-xs text-amber-900/90 mt-2 space-y-1 leading-relaxed">
                    <div>Add the Gmail SMTP settings in your deployment environment variables (Cloudflare Worker/hosting secrets), then redeploy:</div>
                    <div className="font-mono-tech bg-white/70 rounded-lg p-2 mt-1 break-all">SMTP_HOST=smtp.gmail.com • SMTP_PORT=587 • SMTP_SECURE=false • SMTP_USER=kaffiikanimalfeeds@gmail.com • SMTP_PASS=&lt;Gmail App Password&gt; • SMTP_FROM="Kaffiika Animal Feeds &lt;kaffiikanimalfeeds@gmail.com&gt;" • FRONTEND_URL=https://kaffiika.brownjh18.workers.dev</div>
                  </div>
                )}
              </div>
              <div className="p-4 rounded-2xl bg-white border border-sky-200">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Email Audience</div>
                <div className="grid grid-cols-3 gap-2 mt-3">
                  <div className="p-3 rounded-xl bg-[#F4F7FB] border border-sky-100"><div className="text-[11px] font-semibold text-slate-500">Registered</div><div className="text-xl font-bold text-[#0A1E3C]">{emailOverview?.audience?.registered ?? '-'}</div></div>
                  <div className="p-3 rounded-xl bg-[#F4F7FB] border border-sky-100"><div className="text-[11px] font-semibold text-slate-500">Newsletter</div><div className="text-xl font-bold text-[#0A1E3C]">{emailOverview?.audience?.subscribers ?? '-'}</div></div>
                  <div className="p-3 rounded-xl bg-[#E6EFF8] border border-sky-200"><div className="text-[11px] font-semibold text-[#065AA7]">Total Recipients</div><div className="text-xl font-bold text-[#065AA7]">{emailOverview?.audience?.total ?? '-'}</div></div>
                </div>
                <div className="text-[11px] text-slate-500 mt-2">Registered customers with verified email and email updates enabled, plus confirmed blog subscribers. Admin accounts are excluded.</div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-sky-200 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-base font-bold text-[#0A1E3C]">Compose Email Update</h4>
                  <p className="text-xs text-slate-500">Tip: prefill from a product or blog post below, then edit before sending. Use the test button first.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-bold text-slate-600">Quick Fill from Product</span>
                  <select defaultValue="" onChange={(e) => { if (e.target.value) prefillEmailFromProduct(e.target.value); e.target.value = ''; }} className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm">
                    <option value="">Select a product...</option>
                    {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.units})</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-600">Quick Fill from Blog Post</span>
                  <select defaultValue="" onChange={(e) => { if (e.target.value) prefillEmailFromBlog(e.target.value); e.target.value = ''; }} className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm">
                    <option value="">Select a blog post...</option>
                    {blogs.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-bold text-slate-600">Update Type</span>
                  <select value={emailForm.type} onChange={(e) => setEmailForm({ ...emailForm, type: e.target.value as typeof emailForm.type })} className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm">
                    <option value="announcement">General Announcement</option>
                    <option value="product_update">Product Update</option>
                    <option value="price_update">Product Price Update</option>
                    <option value="blog_update">Blog / News Update</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-600">Email Subject (optional - auto-generated if empty)</span>
                  <input value={emailForm.subject} onChange={(e) => setEmailForm({ ...emailForm, subject: e.target.value })} placeholder="e.g. Price Update: December 2026" className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-bold text-slate-600">Headline *</span>
                <input value={emailForm.title} onChange={(e) => setEmailForm({ ...emailForm, title: e.target.value })} placeholder="e.g. New prices effective 14 December 2026" className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
              </label>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-bold text-slate-600">Short Intro (optional)</span>
                  <input value={emailForm.intro} onChange={(e) => setEmailForm({ ...emailForm, intro: e.target.value })} placeholder="One-line summary shown near the top" className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-600">Image URL (optional)</span>
                  <input value={emailForm.imageUrl} onChange={(e) => setEmailForm({ ...emailForm, imageUrl: e.target.value })} placeholder="https://... or /kaffiika-media/..." className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-bold text-slate-600">Message *</span>
                <textarea rows={5} value={emailForm.message} onChange={(e) => setEmailForm({ ...emailForm, message: e.target.value })} placeholder="Write the update message. Each new line appears as a paragraph in the email." className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
              </label>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-bold text-slate-600">Button URL (optional)</span>
                  <input value={emailForm.ctaUrl} onChange={(e) => setEmailForm({ ...emailForm, ctaUrl: e.target.value })} placeholder="/products or https://..." className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-600">Button Label (optional)</span>
                  <input value={emailForm.ctaLabel} onChange={(e) => setEmailForm({ ...emailForm, ctaLabel: e.target.value })} placeholder="e.g. View Products" className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
                </label>
              </div>

              {(emailForm.type === 'product_update' || emailForm.type === 'price_update') && (
                <div className="p-3.5 rounded-xl bg-[#F4F7FB] border border-sky-100 space-y-2">
                  <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
                    <input type="checkbox" checked={attachPriceList} onChange={(e) => setAttachPriceList(e.target.checked)} className="mt-0.5 w-4 h-4 rounded border-sky-300 text-[#065AA7]" />
                    <span><strong className="text-[#0A1E3C]">Attach the complete product price list ({products.length} products)</strong><span className="block text-slate-500 mt-0.5">Adds every product with its current price, unit and code to the email. If unchecked, only quick-filled product highlights are attached.</span></span>
                  </label>
                  {!attachPriceList && emailItems.length > 0 && (
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 bg-white rounded-lg border border-sky-100 px-3 py-2">
                      <span>{emailItems.length} product highlight{emailItems.length === 1 ? '' : 's'} attached: {emailItems.map((i) => i.title).join(', ')}</span>
                      <button type="button" onClick={() => setEmailItems([])} className="text-red-600 font-bold cursor-pointer">Clear</button>
                    </div>
                  )}
                </div>
              )}

              {emailForm.imageUrl.trim() && (
                <div><img src={emailForm.imageUrl} alt="Email preview" className="w-full max-w-[240px] h-32 object-cover rounded-xl border border-sky-200 bg-[#F4F7FB]" /></div>
              )}

              <div className="border-t border-sky-100 pt-4 flex flex-col lg:flex-row lg:items-end gap-3">
                <label className="block flex-1">
                  <span className="text-xs font-bold text-slate-600">Send a Test Email To</span>
                  <input type="email" value={emailForm.testTo} onChange={(e) => setEmailForm({ ...emailForm, testTo: e.target.value })} placeholder="you@example.com" className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-sky-200 text-sm" />
                </label>
                <button type="button" disabled={emailTestBusy || emailBusy || !emailOverview?.config?.configured} onClick={sendTestEmailUpdate} className="px-4 py-2.5 rounded-xl bg-white border border-sky-200 hover:bg-sky-50 text-[#065AA7] text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap">{emailTestBusy ? 'Sending Test...' : 'Send Test Email'}</button>
                <button type="button" disabled={emailBusy || emailTestBusy || !emailOverview?.config?.configured || !emailOverview?.audience?.total} onClick={() => {
                  const payload = buildEmailPayload();
                  if (!payload.title) { notify('Headline is required.'); return; }
                  if (!payload.message && !payload.items.length) { notify('Add a message or product highlights.'); return; }
                  const count = Number(emailOverview?.audience?.total) || 0;
                  setConfirmDialog({
                    title: 'Send Email Update',
                    message: `Send "${payload.title}" to ${count} recipient${count === 1 ? '' : 's'}? This cannot be undone.`,
                    confirmLabel: 'Send Email Update',
                    busyLabel: 'Starting...',
                    tone: 'primary',
                    onConfirm: () => { void runEmailBroadcast(); },
                  });
                }} className="px-5 py-2.5 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap inline-flex items-center justify-center gap-2"><Mail className="w-4 h-4" />{emailBusy ? 'Sending...' : `Send to ${emailOverview?.audience?.total ?? 0} Recipients`}</button>
              </div>
              {!emailOverview?.config?.configured && <div className="text-[11px] text-amber-700">Connect Gmail SMTP credentials to enable test and broadcast sending.</div>}
              {emailOverview?.config?.configured && !emailOverview?.audience?.total && <div className="text-[11px] text-slate-500">There are no eligible recipients yet. Registered customers with verified emails are added automatically, and visitors can subscribe from the blog page.</div>}

              {emailProgress && (
                <div className="p-4 rounded-xl bg-[#F4F7FB] border border-sky-100">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#0A1E3C]">
                    <span>{emailProgress.done ? 'Sending finished' : 'Sending email update...'}</span>
                    <span>{emailProgress.sent + emailProgress.failed} / {emailProgress.total} processed • {emailProgress.sent} sent • {emailProgress.failed} failed</span>
                  </div>
                  <div className="mt-2 h-2.5 rounded-full bg-sky-100 overflow-hidden">
                    <div className="h-full bg-[#065AA7] transition-all" style={{ width: `${emailProgress.total > 0 ? Math.min(100, Math.round(((emailProgress.sent + emailProgress.failed) / emailProgress.total) * 100)) : 0}%` }} />
                  </div>
                  <div className="text-[11px] text-slate-500 mt-2">Emails are sent in small batches to stay within server time limits and Gmail sending limits.</div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white rounded-2xl border border-sky-200 p-5">
                <h4 className="text-sm font-bold text-[#0A1E3C]">Recent Blog Subscribers</h4>
                <p className="text-[11px] text-slate-500 mt-0.5">Visitors who subscribed from the blog page. Only confirmed subscribers receive updates.</p>
                <div className="mt-3 space-y-2">
                  {(emailOverview?.recentSubscribers || []).map((s: any) => (
                    <div key={s.email} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F4F7FB] border border-sky-100 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#0A1E3C] truncate">{s.email}</div>
                        {s.name && <div className="text-slate-500 truncate">{s.name}</div>}
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${s.confirmed && s.optIn ? 'bg-green-100 text-green-700' : s.optIn ? 'bg-amber-100 text-amber-700' : 'bg-slate-200 text-slate-600'}`}>{s.confirmed && s.optIn ? 'Confirmed' : s.optIn ? 'Pending' : 'Unsubscribed'}</span>
                    </div>
                  ))}
                  {(emailOverview?.recentSubscribers || []).length === 0 && <div className="text-xs text-slate-400 p-3 text-center rounded-xl bg-[#F4F7FB]">No blog subscribers yet.</div>}
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-sky-200 p-5">
                <h4 className="text-sm font-bold text-[#0A1E3C]">Recent Email Activity</h4>
                <p className="text-[11px] text-slate-500 mt-0.5">Tests, broadcasts, subscriptions and unsubscribes.</p>
                <div className="mt-3 space-y-2 max-h-72 overflow-y-auto">
                  {(emailOverview?.recentActivity || []).map((a: any) => (
                    <div key={a.id} className="p-2.5 rounded-xl bg-[#F4F7FB] border border-sky-100 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#065AA7]">{a.action}</span>
                        <span className="text-slate-400 font-mono-tech">{a.createdAt ? new Date(a.createdAt).toLocaleString() : ''}</span>
                      </div>
                      <div className="text-slate-500 mt-1 break-words">{a.actorEmail || 'system'}{a.details ? ` • ${JSON.stringify(a.details)}` : ''}</div>
                    </div>
                  ))}
                  {(emailOverview?.recentActivity || []).length === 0 && <div className="text-xs text-slate-400 p-3 text-center rounded-xl bg-[#F4F7FB]">No email activity yet.</div>}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeModule === 'logs' && (
          <div className="space-y-4">
            <div className="bg-white p-5 rounded-2xl border border-sky-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xl font-bold text-[#0A1E3C]">System Activity Logs ({logs.length})</h3>
                  <p className="text-xs text-slate-500">Tracks sign-ins, orders, admin actions, and profile changes.</p>
                </div>
                <button type="button" onClick={refreshAdminData} className="px-4 py-2 rounded-xl bg-[#E6EFF8] hover:bg-sky-100 text-[#065AA7] text-xs font-bold cursor-pointer">Refresh</button>
              </div>
              <div className="p-4 rounded-xl bg-[#F4F7FB] border border-sky-100 space-y-3">
                <div className="flex flex-wrap items-center gap-3 justify-between">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Export Logs Report (PDF)</div>
                    <div className="text-[11px] text-slate-500">Header includes Kaffiika logo and selected branch details.</div>
                  </div>
                  <select value={reportBranchId} onChange={(e) => setReportBranchId(e.target.value)} className="px-3 py-2 rounded-xl bg-white border border-sky-300 text-xs font-bold text-[#0A1E3C]">
                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
                <div className="text-[11px] text-slate-600">
                  Branch: <strong>{selectedReportBranch?.name || '-'}</strong> • {selectedReportBranch?.phones?.[0] || 'No phone'} • {selectedReportBranch?.email || 'No email'}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={!!reportBusy} onClick={() => handleExportLogs('download')} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer disabled:opacity-60"><Download className="w-4 h-4" />{reportBusy === 'logs-download' ? 'Generating...' : 'Download PDF'}</button>
                  <button type="button" disabled={!!reportBusy || !selectedReportBranch?.email} onClick={() => handleExportLogs('email')} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-sky-200 hover:bg-sky-50 text-[#065AA7] text-xs font-bold cursor-pointer disabled:opacity-60"><Mail className="w-4 h-4" />{reportBusy === 'logs-email' ? 'Preparing...' : 'Send via Email'}</button>
                  <button type="button" disabled={!!reportBusy || !selectedReportBranch?.phones?.[0]} onClick={() => handleExportLogs('whatsapp')} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#061A36] text-xs font-bold cursor-pointer disabled:opacity-60"><MessageCircle className="w-4 h-4" />{reportBusy === 'logs-whatsapp' ? 'Preparing...' : 'Send via WhatsApp'}</button>
                </div>
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-sky-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#F4F7FB] text-slate-600 text-xs uppercase">
                    <tr>
                      <th className="text-left px-4 py-3">Time</th>
                      <th className="text-left px-4 py-3">Admin / User</th>
                      <th className="text-left px-4 py-3">Action</th>
                      <th className="text-left px-4 py-3">Entity</th>
                      <th className="text-left px-4 py-3">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((l: any) => (
                      <tr key={l.id} className="border-t border-sky-100 align-top">
                        <td className="px-4 py-3 font-mono-tech text-xs text-slate-500 whitespace-nowrap">{new Date(l.created_at).toLocaleString()}</td>
                        <td className="px-4 py-3 text-xs"><div className="font-semibold text-[#0A1E3C]">{l.actor_email || 'system'}</div><div className="text-slate-400">{l.actor_role || '-'}</div></td>
                        <td className="px-4 py-3 text-xs font-semibold text-[#065AA7]">{l.action}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">{l.entity_type || '-'}{l.entity_id ? ` #${l.entity_id}` : ''}</td>
                        <td className="px-4 py-3 text-[11px] text-slate-500 font-mono-tech max-w-[320px] break-words">{l.details ? JSON.stringify(l.details) : '-'}</td>
                      </tr>
                    ))}
                    {logs.length === 0 && (
                      <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400 text-sm">No logs yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeModule === 'settings' && (
          <div className="max-w-xl bg-white rounded-2xl border border-sky-200 shadow-sm p-6 space-y-5">
            <div>
              <h3 className="text-lg font-bold text-[#0A1E3C]">Admin Settings</h3>
              <p className="text-sm text-slate-500">Admin access is managed through normal user accounts and roles.</p>
            </div>
            <div className="space-y-3 text-sm">
              <div className="p-4 rounded-xl bg-[#F4F7FB] border border-sky-100"><div className="text-xs font-bold uppercase text-slate-400">Signed in as</div><div className="font-bold text-[#0A1E3C]">{currentUser?.name || 'Admin'}</div><div className="text-slate-500 text-xs">{currentUser?.email}</div><div className="mt-1"><span className={`text-[10px] font-mono-tech font-bold px-2 py-0.5 rounded-full ${isSuper ? 'bg-amber-100 text-amber-700' : 'bg-sky-100 text-[#065AA7]'}`}>{isSuper ? 'SUPER ADMIN' : 'ADMIN'}</span></div></div>
              <div className="p-4 rounded-xl bg-[#F4F7FB] border border-sky-100 text-slate-600 text-xs leading-relaxed">
                <strong className="text-[#0A1E3C]">Role management:</strong> Only the super admin can appoint or remove admin roles from the Users module. Admin users can access this dashboard automatically after signing in.
              </div>
            </div>
          </div>
        )}
          </main>
        </div>
      </div>

      {/* Confirm Dialog */}
      {confirmDialog && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" onClick={() => !confirmBusy && setConfirmDialog(null)}>
          <div className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" />
          <div className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-sky-200 overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="p-5">
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center mb-3 ${confirmDialog.tone === 'primary' ? 'bg-sky-50 text-[#065AA7]' : 'bg-rose-50 text-rose-600'}`}>{confirmDialog.tone === 'primary' ? <Mail className="w-6 h-6" /> : <Trash2 className="w-6 h-6" />}</div>
              <h3 className="text-lg font-bold text-[#0A1E3C]">{confirmDialog.title}</h3>
              <p className="text-sm text-slate-600 mt-1.5">{confirmDialog.message}</p>
            </div>
            <div className="px-5 py-4 bg-slate-50 border-t border-sky-100 flex items-center justify-end gap-2.5">
              <button type="button" disabled={confirmBusy} onClick={() => setConfirmDialog(null)} className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-sm font-bold cursor-pointer disabled:opacity-60">Cancel</button>
              <button type="button" disabled={confirmBusy} onClick={async () => { try { setConfirmBusy(true); await confirmDialog.onConfirm(); } finally { setConfirmBusy(false); setConfirmDialog(null); } }} className={`px-4 py-2.5 rounded-xl text-white text-sm font-bold cursor-pointer disabled:opacity-60 ${confirmDialog.tone === 'primary' ? 'bg-[#065AA7] hover:bg-[#044685]' : 'bg-rose-600 hover:bg-rose-700'}`}>{confirmBusy ? (confirmDialog.busyLabel || 'Deleting...') : (confirmDialog.confirmLabel || 'Delete')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile drawer */}
      {mobileNavOpen && (
        <div className="md:hidden fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileNavOpen(false)} />
          <div className="absolute left-0 top-0 bottom-0 w-[85%] max-w-sm bg-white shadow-2xl border-r border-sky-200">
            <SidebarContent mobile />
          </div>
        </div>
      )}

      {/* Mobile bottom nav */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur border-t border-sky-200 px-2 py-1.5">
        <div className="grid grid-cols-5 gap-1">
          {navGroups.slice(0, 3).map((group) => {
            const GroupIcon = group.icon;
            const active = activeGroup === group.id;
            const target = group.items[0].id;
            return (
              <button key={group.id} type="button" onClick={() => goTo(target)} className={`flex flex-col items-center justify-center gap-0.5 py-2 rounded-xl text-[10px] font-bold cursor-pointer ${active ? 'text-[#065AA7] bg-[#E6EFF8]' : 'text-slate-500'}`}>
                <GroupIcon className="w-5 h-5" />
                <span>{group.label}</span>
              </button>
            );
          })}
          <button type="button" onClick={() => goTo('blogs')} className={`flex flex-col items-center justify-center gap-0.5 py-2 rounded-xl text-[10px] font-bold cursor-pointer ${activeModule === 'blogs' ? 'text-[#065AA7] bg-[#E6EFF8]' : 'text-slate-500'}`}>
            <FileText className="w-5 h-5" />
            <span>Blogs</span>
          </button>
          <button type="button" onClick={() => setMobileNavOpen(true)} className={`flex flex-col items-center justify-center gap-0.5 py-2 rounded-xl text-[10px] font-bold cursor-pointer ${mobileNavOpen || activeGroup === 'system' ? 'text-[#065AA7] bg-[#E6EFF8]' : 'text-slate-500'}`}>
            <Menu className="w-5 h-5" />
            <span>Menu</span>
          </button>
        </div>
      </nav>
    </div>
  );
};
