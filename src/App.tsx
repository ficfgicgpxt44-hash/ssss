/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import Navbar from './components/Navbar';
import Hero from './components/Hero';
import CV from './components/CV';
import Gallery from './components/Gallery';
import Contact from './components/Contact';
import AdminDashboard from './components/AdminDashboard';
import SecurityShield from './components/SecurityShield';
import { useState, useEffect } from 'react';
import { getAdminToken } from './lib/adminAuth';

export default function App() {
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  useEffect(() => {
    try {
      if (getAdminToken()) return;
      if (sessionStorage.getItem('sami_visit_logged')) return;
      sessionStorage.setItem('sami_visit_logged', String(Date.now()));
      fetch('/api/visits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: window.location.pathname || '/' }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Ignore tracking errors
    }
  }, []);

  const handleCloseAdmin = () => {
    setIsAdminOpen(false);
    setRefreshTrigger(prev => prev + 1);
  };

  return (
    <div className="min-h-screen bg-dark font-sans overflow-x-hidden select-none">
      <SecurityShield disabled={isAdminOpen} />
      <Navbar onAdminOpen={() => setIsAdminOpen(true)} />
      <main>
        <Hero />
        <CV />
        <Gallery onAdminOpen={() => setIsAdminOpen(true)} refreshTrigger={refreshTrigger} />
        <Contact />
      </main>

      {isAdminOpen && <AdminDashboard onClose={handleCloseAdmin} />}
    </div>
  );
}




