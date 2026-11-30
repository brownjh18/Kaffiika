import React from 'react';
import { COMPANY_INFO, PageRoute } from '../data/kaffiikaData';
import { PageHeaderBanner } from '../components/PageHeaderBanner';

interface Props { onNavigate: (page: PageRoute) => void; }

export const RefundPolicyPage: React.FC<Props> = ({ onNavigate }) => (
  <div className="min-h-screen bg-[#F4F7FB]">
    <PageHeaderBanner title="Refund Policy" subtitle="How Kaffiika Animal Feeds handles cancellations, refund eligibility, and refund progress for paid orders." currentPage="/refund-policy" badgeText="LEGAL & TRUST" onNavigate={onNavigate} />
    <div className="max-w-[980px] mx-auto px-4 sm:px-6 lg:px-8 py-14">
      <div className="bg-white rounded-2xl border border-sky-200 shadow-xs p-6 sm:p-8 space-y-6 text-sm text-slate-700 leading-relaxed">
        <p><strong>Last updated:</strong> November 30, 2026</p>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-[#0A1E3C]">1. Eligibility</h2>
          <p>Refunds may be considered for orders that were <strong>successfully paid</strong> and later <strong>cancelled</strong> before dispatch, or where delivery could not be fulfilled by Kaffiika Animal Feeds. Orders already dispatched or collected may be handled under our Delivery & Pickup Policy for returns/issues.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-[#0A1E3C]">2. Refund Request Process</h2>
          <p>To request a refund, contact our team with your order reference, payment details, and reason for cancellation. For paid mobile money orders, provide the phone number/account used for payment where possible.</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Order reference (e.g. KAF-XXXXXX)</li>
            <li>Customer name and contact number</li>
            <li>Payment confirmation/reference</li>
            <li>Reason for cancellation/refund request</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-[#0A1E3C]">3. Refund Progress Statuses</h2>
          <p>Once a refund is initiated, you can track its progress in your account under <strong>Track Orders</strong>. Typical statuses include:</p>
          <ul className="list-disc pl-5 space-y-1">
            <li><strong>Requested:</strong> Refund request received and pending review.</li>
            <li><strong>Approved:</strong> Refund approved and queued for processing.</li>
            <li><strong>Processing:</strong> Refund is being processed through the original payment channel or approved manual method.</li>
            <li><strong>Refunded:</strong> Refund completed.</li>
            <li><strong>Rejected:</strong> Refund request was not approved; our team will provide a reason.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-[#0A1E3C]">4. Mobile Money Refunds (MTN/Airtel via Pesapal)</h2>
          <p>For orders paid through Pesapal mobile money, approved refunds are processed back to the original payment method where possible. Processing time may vary depending on payment provider confirmation and verification requirements.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-[#0A1E3C]">5. Timeline</h2>
          <p>Refund review typically begins after we receive all required order and payment details. Processing times depend on order status, payment channel, and provider settlement timelines. We will communicate updates through your order tracking details and/or direct contact.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-[#0A1E3C]">6. Contact for Refund Support</h2>
          <p>For refund requests or questions, contact Kaffiika Animal Feeds:</p>
          <p><strong>Phone:</strong> {COMPANY_INFO.primaryPhone}<br /><strong>Email:</strong> {COMPANY_INFO.email}<br /><strong>Office:</strong> {COMPANY_INFO.headquarters}</p>
        </section>
      </div>
    </div>
  </div>
);