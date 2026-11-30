"use client";

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import MemberCard from './MemberCard';
import styles from './OurTeam.module.css';

const OurTeam = () => {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadCategories() {
      setLoading(true);
      setError('');
      try {
        const response = await fetch('/api/members', { cache: 'no-store' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Unable to load members');
        if (active) setCategories(Array.isArray(data.categories) ? data.categories : []);
      } catch (loadError) {
        if (active) setError(loadError.message);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadCategories();
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const featuredCategories = categories
    .filter((category) => category.is_active)
    .slice(0, 3)
    .map((category) => ({ ...category, members: category.members.slice(0, 3) }));

  return (
    <section className={`container py-5 ${styles.section}`}>
      <div className={styles.heading}>
        <p>Our people</p>
        <h2>Meet Our Members</h2>
        <span>Get to know the people working together for our community.</span>
      </div>

      {loading ? (
        <p className={styles.message}>Loading members...</p>
      ) : error ? (
        <div className={styles.message} role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
        </div>
      ) : featuredCategories.length === 0 ? (
        <p className={styles.message}>Member profiles will be displayed here soon.</p>
      ) : (
        <div className={styles.categories}>
          {featuredCategories.map((category) => (
            <section className={styles.category} key={category.id}>
              <header>
                <h3>{category.name}</h3>
                <span>Featured members</span>
              </header>
              <div className={styles.members}>
                {category.members.map((member) => (
                  <MemberCard key={member.id} member={member} compact />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <Link href="/our-members" className={`btn btn-success ${styles.moreLink}`}>
        Meet all members
      </Link>
    </section>
  );
};

export default OurTeam;
