const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true }));

const publicDir = path.join(__dirname, 'public');
const uploadsDir = path.join(__dirname, 'uploads');
const bookingsFile = path.join(__dirname, 'online_bookings.json');
const catalogFile = path.join(__dirname, 'online_catalog.json');

if (!fs.existsSync(publicDir)) fs.mkdirSync(publicDir, { recursive: true });
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
if (!fs.existsSync(bookingsFile)) fs.writeFileSync(bookingsFile, '[]', 'utf8');
if (!fs.existsSync(catalogFile)) {
  fs.writeFileSync(catalogFile, JSON.stringify({
    upiId: '8745869645@paytm',
    salonName: 'Sakshi Makeover & Unisex Salon',
    address: 'R-9, Opp. Bagga Jewellers, Shakarpur Main Market, Delhi - 110092',
    services: [
      { name: 'Basic Hydra Facial', rate: 1499, bookingAdvance: 300 },
      { name: 'Any Hair Cut- Women', rate: 350, bookingAdvance: 0 },
      { name: 'Threading', rate: 40, bookingAdvance: 0 }
    ]
  }, null, 2), 'utf8');
}

app.use('/downloads', express.static(publicDir));
app.use('/uploads', express.static(uploadsDir));

app.get('/version.json', (req, res) => {
  const vPath = path.join(publicDir, 'version.json');
  if (fs.existsSync(vPath)) {
    res.sendFile(vPath);
  } else {
    res.status(404).json({ error: 'version.json not found' });
  }
});

// PDF Upload Route for WhatsApp Bills
app.post('/api/upload-pdf', (req, res) => {
  try {
    const { filename, pdfBase64 } = req.body;
    if (!filename || !pdfBase64) {
      return res.status(400).json({ error: 'Missing filename or pdfBase64' });
    }
    const safeName = path.basename(filename);
    const filePath = path.join(uploadsDir, safeName);
    fs.writeFileSync(filePath, Buffer.from(pdfBase64, 'base64'));
    const host = req.get('host');
    const protocol = req.headers['x-forwarded-proto'] || req.protocol;
    res.json({ success: true, url: `${protocol}://${host}/uploads/${safeName}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function readCatalog() {
  try {
    return JSON.parse(fs.readFileSync(catalogFile, 'utf8'));
  } catch (_) {
    return { upiId: '8745869645@paytm', salonName: 'Sakshi Makeover & Unisex Salon', address: '', services: [] };
  }
}

// POS syncs services, rates & custom bookingAdvance amounts here
app.post('/api/sync-catalog', (req, res) => {
  try {
    const { upiId, salonName, address, services } = req.body;
    const current = readCatalog();
    const updated = {
      upiId: (upiId || current.upiId || '8745869645@paytm').trim(),
      salonName: (salonName || current.salonName || 'Sakshi Makeover & Unisex Salon').trim(),
      address: (address || current.address || '').trim(),
      services: Array.isArray(services) ? services : current.services
    };
    fs.writeFileSync(catalogFile, JSON.stringify(updated, null, 2), 'utf8');
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/catalog', (req, res) => {
  res.json(readCatalog());
});

function readBookings() {
  try {
    return JSON.parse(fs.readFileSync(bookingsFile, 'utf8'));
  } catch (_) {
    return [];
  }
}

function writeBookings(list) {
  fs.writeFileSync(bookingsFile, JSON.stringify(list, null, 2), 'utf8');
}

app.get('/api/bookings', (req, res) => {
  res.json(readBookings());
});

app.post('/api/bookings', (req, res) => {
  try {
    const { name, phone, date, time, service, stylist, advanceAmount, utrNumber } = req.body;
    if (!name || !phone || !date) {
      return res.status(400).json({ error: 'Name, phone, and date are required.' });
    }
    let formattedDate = date;
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const [y, m, d] = date.split('-');
      formattedDate = `${d}-${m}-${y}`;
    }

    const adv = parseInt(advanceAmount || '0', 10) || 0;
    const utr = String(utrNumber || '').trim();

    const bookings = readBookings();
    const newEntry = {
      id: Date.now().toString(),
      name: String(name).trim(),
      phone: String(phone).trim(),
      date: formattedDate,
      time: String(time || '12:00 PM').trim(),
      service: String(service || 'Salon Service').trim(),
      stylist: String(stylist || 'Any Available').trim(),
      advanceAmount: adv,
      advanceMode: adv > 0 ? 'UPI / Online' : 'Cash',
      utrNumber: utr,
      createdAt: new Date().toISOString()
    };
    bookings.unshift(newEntry);
    writeBookings(bookings);
    res.json({ success: true, booking: newEntry });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Online Booking Portal Home Page (/) with Per-Service Custom Advance & UPI QR
app.get('/', (req, res) => {
  const cat = readCatalog();
  const upiId = cat.upiId || '8745869645@paytm';
  const salonName = cat.salonName || 'Sakshi Makeover & Unisex Salon';
  const salonAddr = cat.address || 'R-9, Opp. Bagga Jewellers, Shakarpur Main Market, Delhi - 110092';
  const servicesJson = JSON.stringify(cat.services || []);

  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${salonName} - Online Booking</title>
  <style>
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background: linear-gradient(135deg, #1B1742, #2C2858); margin: 0; padding: 18px; display: flex; justify-content: center; align-items: center; min-height: 100vh; color: #1B1742; }
    .card { background: #fff; width: 100%; max-width: 450px; border-radius: 22px; padding: 26px; box-shadow: 0 18px 40px rgba(0,0,0,0.35); }
    .header { text-align: center; margin-bottom: 18px; }
    .badge { display: inline-block; background: #1B1742; color: #E5B842; font-weight: bold; font-size: 11px; padding: 5px 12px; border-radius: 20px; letter-spacing: 0.8px; margin-bottom: 8px; }
    h1 { margin: 4px 0; font-size: 20px; color: #1B1742; }
    p.sub { margin: 0; font-size: 12px; color: #64748B; }
    label { display: block; font-size: 12px; font-weight: 600; margin: 11px 0 4px; color: #334155; }
    input, select { width: 100%; padding: 10px 12px; border: 1.5px solid #CBD5E1; border-radius: 10px; font-size: 14px; box-sizing: border-box; outline: none; }
    input:focus, select:focus { border-color: #1B1742; }
    .adv-pill { margin-top: 10px; padding: 10px 12px; border-radius: 10px; background: #FEF3C7; border: 1px solid #F59E0B; color: #92400E; font-weight: bold; font-size: 13px; display: none; }
    .upi-box { margin-top: 12px; padding: 14px; border-radius: 14px; background: #F8FAFC; border: 1.5px dashed #1B1742; text-align: center; display: none; }
    .upi-box img { width: 170px; height: 170px; border-radius: 10px; border: 1px solid #E2E8F0; background: #fff; padding: 6px; }
    .upi-btn { display: inline-block; margin-top: 10px; padding: 9px 16px; background: #16A34A; color: #fff; text-decoration: none; font-weight: bold; font-size: 13px; border-radius: 10px; }
    button[type="submit"] { width: 100%; margin-top: 18px; padding: 13px; background: #1B1742; color: #fff; font-weight: bold; font-size: 15px; border: none; border-radius: 12px; cursor: pointer; }
    button[type="submit"]:hover { background: #2C2858; }
    .msg { display: none; margin-top: 14px; padding: 14px; border-radius: 12px; background: #DCFCE7; color: #166534; font-weight: 600; font-size: 13.5px; text-align: center; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div class="badge">ONLINE APPOINTMENT BOOKING</div>
      <h1>${salonName}</h1>
      <p class="sub">${salonAddr}</p>
    </div>
    <form id="bookingForm">
      <label>Full Name *</label>
      <input type="text" id="name" placeholder="Enter your name" required />

      <label>WhatsApp Mobile Number *</label>
      <input type="tel" id="phone" placeholder="e.g. 9876543210" required />

      <label>Preferred Date *</label>
      <input type="date" id="date" required />

      <label>Preferred Time Slot *</label>
      <select id="time">
        <option>11:00 AM</option>
        <option selected>12:00 PM</option>
        <option>01:00 PM</option>
        <option>02:00 PM</option>
        <option>03:00 PM</option>
        <option>04:00 PM</option>
        <option>05:00 PM</option>
        <option>06:00 PM</option>
        <option>07:00 PM</option>
      </select>

      <label>Select Service / Package *</label>
      <select id="serviceSelect" required></select>

      <label>Preferred Stylist (Optional)</label>
      <input type="text" id="stylist" placeholder="Any Available" />

      <div class="adv-pill" id="advInfoPill"></div>

      <div class="upi-box" id="upiBox">
        <div style="font-weight:bold; font-size:13px; margin-bottom:6px; color:#1B1742;">Scan QR or Pay via GPay / PhonePe / Paytm</div>
        <img id="qrImg" src="" alt="UPI QR Code" />
        <div style="font-size:12px; color:#475569; margin-top:6px;">UPI ID: <b>${upiId}</b></div>
        <a id="upiDeepLink" class="upi-btn" href="#">Open UPI App & Pay Now</a>
        <label style="text-align:left; margin-top:12px;">Enter 12-Digit UPI Ref / UTR Number *</label>
        <input type="text" id="utrNumber" placeholder="e.g. 432198765432" />
      </div>

      <button type="submit" id="submitBtn">Confirm Appointment</button>
    </form>
    <div class="msg" id="successMsg">✅ Appointment Confirmed! Aapki booking aur advance details salon POS mein sync ho gayi hain.</div>
  </div>

  <script>
    const upiId = "${upiId}";
    const salonName = "${salonName}";
    const catalogServices = ${servicesJson};
    document.getElementById('date').valueAsDate = new Date();

    const serviceSel = document.getElementById('serviceSelect');
    const advPill = document.getElementById('advInfoPill');
    const upiBox = document.getElementById('upiBox');
    const qrImg = document.getElementById('qrImg');
    const upiLink = document.getElementById('upiDeepLink');
    const utrInput = document.getElementById('utrNumber');

    if (catalogServices.length === 0) {
      const opt = document.createElement('option');
      opt.value = 'Salon Service';
      opt.textContent = 'Salon Service';
      opt.dataset.advance = '0';
      serviceSel.appendChild(opt);
    } else {
      catalogServices.forEach((s) => {
        const opt = document.createElement('option');
        opt.value = s.name;
        const adv = parseInt(s.bookingAdvance || '0', 10) || 0;
        opt.textContent = adv > 0
          ? \`\${s.name} (Rs. \${s.rate} | Advance: Rs. \${adv})\`
          : \`\${s.name} (Rs. \${s.rate})\`;
        opt.dataset.advance = adv.toString();
        serviceSel.appendChild(opt);
      });
    }

    function updateAdvanceUI() {
      const selectedOpt = serviceSel.options[serviceSel.selectedIndex];
      const adv = parseInt(selectedOpt?.dataset?.advance || '0', 10) || 0;
      if (adv > 0) {
        advPill.style.display = 'block';
        advPill.textContent = \`Booking Advance Required: Rs. \${adv} (Balance payable at salon)\`;
        const upiUri = \`upi://pay?pa=\${encodeURIComponent(upiId)}&pn=\${encodeURIComponent(salonName)}&am=\${adv}&cu=INR&tn=\${encodeURIComponent('Booking Advance - ' + selectedOpt.value)}\`;
        qrImg.src = \`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=\${encodeURIComponent(upiUri)}\`;
        upiLink.href = upiUri;
        upiLink.textContent = \`Pay Rs. \${adv} via UPI App\`;
        upiBox.style.display = 'block';
        utrInput.required = true;
      } else {
        advPill.style.display = 'none';
        upiBox.style.display = 'none';
        utrInput.required = false;
        utrInput.value = '';
      }
    }

    serviceSel.addEventListener('change', updateAdvanceUI);
    updateAdvanceUI();

    document.getElementById('bookingForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const selectedOpt = serviceSel.options[serviceSel.selectedIndex];
      const amt = parseInt(selectedOpt?.dataset?.advance || '0', 10) || 0;
      if (amt > 0 && utrInput.value.trim().length < 6) {
        alert('Please complete UPI advance payment and enter valid UTR / Transaction ID.');
        return;
      }

      const btn = document.getElementById('submitBtn');
      btn.disabled = true;
      btn.textContent = 'Confirming...';
      try {
        const res = await fetch('/api/bookings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: document.getElementById('name').value,
            phone: document.getElementById('phone').value,
            date: document.getElementById('date').value,
            time: document.getElementById('time').value,
            service: serviceSel.value,
            stylist: document.getElementById('stylist').value || 'Any Available',
            advanceAmount: amt,
            utrNumber: utrInput.value.trim()
          })
        });
        if (res.ok) {
          document.getElementById('bookingForm').reset();
          document.getElementById('date').valueAsDate = new Date();
          updateAdvanceUI();
          document.getElementById('successMsg').style.display = 'block';
        } else {
          alert('Booking failed. Please try again.');
        }
      } catch (err) {
        alert('Network error: ' + err.message);
      }
      btn.disabled = false;
      btn.textContent = 'Confirm Appointment';
    });
  </script>
</body>
</html>`);
});

app.listen(PORT, () => {
  console.log(`Sakshi Salon Server running on port ${PORT}`);
});
