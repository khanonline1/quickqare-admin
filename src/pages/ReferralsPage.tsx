import ReadStatus from "../components/ReadStatus";
import { useRead, useBatch } from "../utils/useRead";
import { decimalInput } from "../utils/decimalInput";
import React, { useState } from "react";
import type { ApiClient } from "../api/adminApi";

type Referral = {
  _id: string;
  referrerId: { name: string; phone: string };
  referredId: { name: string; phone: string };
  status: string;
  rewardGiven: boolean;
  referrerRewardAmount: number;
  couponId?: { code: string; discountValue: number; expiryDate: string };
  createdAt: string;
  completedAt?: string;
};

type ReferralStats = {
  totalReferrals: number;
  pendingReferrals: number;
  completedReferrals: number;
  expiredReferrals: number;
  invalidReferrals: number;
  totalRewardsDistributed: number;
};

const TABS = [
  { key: "management", label: "Management" },
  { key: "settings", label: "Settings" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

type Settings = {
  isEnabled: boolean; referrerRewardAmount: number; newUserDiscountAmount: number;
  minOrderAmount: number; couponExpiryDays: number; maxReferralsPerUser: number; couponDescription: string;
};
type ReferralList = { referrals: Referral[]; pagination: { pages: number } };

export default function ReferralsPage({ api, canEdit = false }: { api: ApiClient; canEdit?: boolean }) {
  const [tab, setTab] = useState<TabKey>("management");
  const [page, setPage] = useState(1);
  const list = useBatch<[ReferralList, ReferralStats]>(api, [
    `/referrals?page=${page}&limit=20`, "/referrals/referral-stats"
  ], "");
  const settings = useRead<Settings>(api, "/referrals/referral-settings");
  const referrals = list.data?.[0].referrals ?? [];
  const stats = list.data?.[1];
  const totalPages = list.data?.[0].pagination.pages ?? 1;
  const loading = list.loading;

  const getStatusColor = (status: string) => {
    switch (status) {
      case "COMPLETED": return "green";
      case "PENDING": return "orange";
      case "EXPIRED": return "red";
      case "INVALID": return "red";
      default: return "gray";
    }
  };

  return (
    <>
      <div className="section" style={{ display: "flex", gap: 8 }}>
        {TABS.map((t) => (
          <button
            key={t.key}
            className={tab === t.key ? "button" : "button secondary"}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "management" && <ReadStatus name="referrals" state={list} />}
      {tab === "management" && list.data && (
        <div className="section">
          <h3>Referral Management</h3>

          {stats && (
            <div className="stats-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "1rem", marginBottom: "2rem" }}>
              <div className="stat-card">
                <div className="stat-value">{stats.totalReferrals}</div>
                <div className="stat-label">Total Referrals</div>
              </div>
              <div className="stat-card">
                <div className="stat-value">{stats.pendingReferrals}</div>
                <div className="stat-label">Pending</div>
              </div>
              <div className="stat-card">
                <div className="stat-value">{stats.completedReferrals}</div>
                <div className="stat-label">Completed</div>
              </div>
              <div className="stat-card">
                <div className="stat-value">₹{stats.totalRewardsDistributed}</div>
                <div className="stat-label">Rewards Distributed</div>
              </div>
            </div>
          )}

          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>Referrer</th>
                  <th>Referred User</th>
                  <th>Status</th>
                  <th>Reward Given</th>
                  <th>Reward Amount</th>
                  <th>Coupon</th>
                  <th>Created</th>
                  <th>Completed</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: "center" }}>Loading...</td>
                  </tr>
                ) : referrals.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: "center" }}>No referrals found</td>
                  </tr>
                ) : (
                  referrals.map((referral) => (
                    <tr key={referral._id}>
                      <td>
                        <div>{referral.referrerId.name}</div>
                        <div className="muted">{referral.referrerId.phone}</div>
                      </td>
                      <td>
                        <div>{referral.referredId.name}</div>
                        <div className="muted">{referral.referredId.phone}</div>
                      </td>
                      <td>
                        <span className={`tag ${getStatusColor(referral.status)}`}>
                          {referral.status}
                        </span>
                      </td>
                      <td>
                        <span className={`tag ${referral.rewardGiven ? 'green' : 'red'}`}>
                          {referral.rewardGiven ? 'Yes' : 'No'}
                        </span>
                      </td>
                      <td>₹{referral.referrerRewardAmount || 0}</td>
                      <td>
                        {referral.couponId ? (
                          <div>
                            <div>{referral.couponId.code}</div>
                            <div className="muted">₹{referral.couponId.discountValue}</div>
                          </div>
                        ) : (
                          <span className="muted">-</span>
                        )}
                      </td>
                      <td>{new Date(referral.createdAt).toLocaleDateString()}</td>
                      <td>
                        {referral.completedAt ? (
                          new Date(referral.completedAt).toLocaleDateString()
                        ) : (
                          <span className="muted">-</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="pagination" style={{ marginTop: "1rem", textAlign: "center" }}>
              <button
                className="button secondary"
                onClick={() => setPage(Math.max(1, page - 1))}
                disabled={page === 1}
              >
                Previous
              </button>
              <span style={{ margin: "0 1rem" }}>
                Page {page} of {totalPages}
              </span>
              <button
                className="button secondary"
                onClick={() => setPage(Math.min(totalPages, page + 1))}
                disabled={page === totalPages}
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      {tab === "settings" && (
        <div className="section">
          <h3>Referral System Settings</h3>
          <ReadStatus state={settings} name="referral settings" />
          {settings.data && <ReferralForm initial={settings.data} api={api} canEdit={canEdit} refresh={settings.retry} />}
        </div>
      )}
    </>
  );
}

function ReferralForm({ api, initial, canEdit, refresh }: {
  api: ApiClient; initial: Settings; canEdit: boolean; refresh: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const settingsLoading = saving || !canEdit;
  const [referralEnabled, setReferralEnabled] = useState(initial.isEnabled);
  const [couponDescription, setCouponDescription] = useState(initial.couponDescription ?? "");
  const [referrerRewardAmount, setReferrerRewardAmount] = useState(String(initial.referrerRewardAmount ?? ""));
  const [newUserDiscountAmount, setNewUserDiscountAmount] = useState(String(initial.newUserDiscountAmount ?? ""));
  const [minOrderAmount, setMinOrderAmount] = useState(String(initial.minOrderAmount ?? ""));
  const [couponExpiryDays, setCouponExpiryDays] = useState(String(initial.couponExpiryDays ?? ""));
  const [maxReferralsPerUser, setMaxReferralsPerUser] = useState(String(initial.maxReferralsPerUser ?? ""));
  const amounts = [referrerRewardAmount, newUserDiscountAmount, minOrderAmount];
  const valid = typeof referralEnabled === "boolean" &&
    amounts.every((value) => Number.isFinite(decimalInput(value))) &&
    [couponExpiryDays, maxReferralsPerUser].every((value) => decimalInput(value, 0) >= 1);
  const saveReferralSettings = async () => {
    if (!valid || settingsLoading) return;
    setSaving(true);
    try {
      const res = await api.put("/referrals/referral-settings", {
        isEnabled: referralEnabled, couponDescription, referrerRewardAmount: Number(referrerRewardAmount),
        newUserDiscountAmount: Number(newUserDiscountAmount), minOrderAmount: Number(minOrderAmount),
        couponExpiryDays: Number(couponExpiryDays), maxReferralsPerUser: Number(maxReferralsPerUser),
      });
      if (!res.success) alert(res.error?.message || "Failed to save referral settings.");
      else { refresh(); alert("Referral settings updated."); }
    } catch {
      alert("Unable to confirm referral changes. Reload and check the saved settings.");
    } finally { setSaving(false); }
  };

  return (
    <>
      {!canEdit && <p className="muted">You have read-only access to referral settings.</p>}
      {!valid && <p role="alert">Enter an amount in each field and positive whole numbers for days and referral limits.</p>}
          <div className="row" style={{ alignItems: "center", marginBottom: "1rem" }}>
            <label className="row" style={{ alignItems: "center" }}>
              <input
                type="checkbox"
                checked={referralEnabled}
                onChange={(e) => setReferralEnabled(e.target.checked)}
                disabled={settingsLoading}
              />
              Enable referral system
            </label>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1rem" }}>
            <div>
              <label>Referrer Reward Amount (₹)</label>
              <input
                type="number"
                value={referrerRewardAmount}
                onChange={(e) => setReferrerRewardAmount(e.target.value)}
                disabled={settingsLoading}
                min="0" step="0.01"
              />
            </div>
            <div>
              <label>New User Discount Amount (₹)</label>
              <input
                type="number"
                value={newUserDiscountAmount}
                onChange={(e) => setNewUserDiscountAmount(e.target.value)}
                disabled={settingsLoading}
                min="0" step="0.01"
              />
            </div>
            <div>
              <label>Minimum Order Amount (₹)</label>
              <input
                type="number"
                value={minOrderAmount}
                onChange={(e) => setMinOrderAmount(e.target.value)}
                disabled={settingsLoading}
                min="0" step="0.01"
              />
            </div>
            <div>
              <label>Coupon Expiry Days</label>
              <input
                type="number"
                value={couponExpiryDays}
                onChange={(e) => setCouponExpiryDays(e.target.value)}
                disabled={settingsLoading}
                min="1"
              />
            </div>
            <div>
              <label>Max Referrals Per User</label>
              <input
                type="number"
                value={maxReferralsPerUser}
                onChange={(e) => setMaxReferralsPerUser(e.target.value)}
                disabled={settingsLoading}
                min="1"
              />
            </div>
          </div>

          <div style={{ marginBottom: "1rem" }}>
            <label>Coupon Description</label>
            <input
              type="text"
              value={couponDescription}
              onChange={(e) => setCouponDescription(e.target.value)}
              disabled={settingsLoading}
              style={{ width: "100%" }}
            />
          </div>

          {canEdit && <button className="button" onClick={saveReferralSettings} disabled={settingsLoading || !valid}>
            Save Referral Settings
          </button>}

          <p className="muted" style={{ marginTop: "1rem" }}>
            When a new user signs up with a referral code and completes their first booking above the minimum order amount,
            the referrer receives the reward amount in their wallet and the new user gets a discount coupon.
          </p>
    </>
  );
}
