-- 1. Additional Shivamogga Prepaid Auto Stands
INSERT INTO auto_stands (name, area, lat, lng) VALUES
  ('Durgigudi Main Circle Auto Stand', 'Durgigudi, Shivamogga', 13.9348, 75.5689),
  ('Gopi Circle Prepaid Auto Stand', 'Gopi Circle, Shivamogga', 13.9316, 75.5675),
  ('Vinoba Nagar Market Stand', 'Vinoba Nagar, Shivamogga', 13.9462, 75.5618),
  ('Sagar Road Bus Stop Stand', 'Sagar Road, Shivamogga', 13.9395, 75.5582),
  ('Sahyadri College Gate Auto Stand', 'Vidya Nagar, Shivamogga', 13.9221, 75.5668)
ON CONFLICT DO NOTHING;

-- 2. Sample Passenger Accounts (Password hash matches your seeded hash)
INSERT INTO users (role, name, phone, password_hash) VALUES
  ('passenger', 'Ananya Kulkarni', '9900112201', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy'),
  ('passenger', 'Karthik Bhat',    '9900112202', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy'),
  ('passenger', 'Deepa Hegde',     '9900112203', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy')
ON CONFLICT (phone) DO NOTHING;

-- 3. Additional Sample Drivers (Users)
INSERT INTO users (role, name, phone, password_hash) VALUES
  ('driver', 'Basavaraj Patil',  '9845001006', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy'),
  ('driver', 'Nagaraj Acharya',  '9845001007', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy'),
  ('driver', 'Vijayendra Nayak', '9845001008', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy'),
  ('driver', 'Shankar Murthy',   '9845001009', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy'),
  ('driver', 'Ganesh Kamath',    '9845001010', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy'),
  ('driver', 'Mahesh Poojary',   '9845001011', '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy')
ON CONFLICT (phone) DO NOTHING;

-- 4. Additional Sample Driver Profiles
INSERT INTO drivers (
  user_id, auto_number, vehicle_reg_no, dl_number, photo_url, status, is_available, qr_token, current_lat, current_lng, speed_kmh, approved_at
) VALUES
  (
    (SELECT id FROM users WHERE phone = '9845001006'),
    'KA-14-F-6601', 'KA-14-2024-06601', 'KA14 20200006601',
    'https://api.dicebear.com/9.x/avataaars/svg?seed=Basavaraj',
    'ACTIVE', TRUE, 'SHV-DEMO1006', 13.9348, 75.5689, 25, NOW()
  ),
  (
    (SELECT id FROM users WHERE phone = '9845001007'),
    'KA-14-G-7702', 'KA-14-2025-07702', 'KA14 20210007702',
    'https://api.dicebear.com/9.x/avataaars/svg?seed=Nagaraj',
    'ACTIVE', TRUE, 'SHV-DEMO1007', 13.9316, 75.5675, 14, NOW()
  ),
  (
    (SELECT id FROM users WHERE phone = '9845001008'),
    'KA-14-H-8803', 'KA-14-2023-08803', 'KA14 20170008803',
    'https://api.dicebear.com/9.x/avataaars/svg?seed=Vijayendra',
    'ACTIVE', FALSE, 'SHV-DEMO1008', 13.9462, 75.5618, 0, NOW()
  ),
  (
    (SELECT id FROM users WHERE phone = '9845001009'),
    'KA-14-J-9904', 'KA-14-2026-09904', 'KA14 20220009904',
    'https://api.dicebear.com/9.x/avataaars/svg?seed=Shankar',
    'PENDING', FALSE, NULL, 13.9395, 75.5582, 0, NULL
  ),
  (
    (SELECT id FROM users WHERE phone = '9845001010'),
    'KA-14-K-1105', 'KA-14-2026-01105', 'KA14 20230001105',
    'https://api.dicebear.com/9.x/avataaars/svg?seed=Ganesh',
    'PENDING', FALSE, NULL, 13.9221, 75.5668, 0, NULL
  ),
  (
    (SELECT id FROM users WHERE phone = '9845001011'),
    'KA-14-L-2206', 'KA-14-2021-02206', 'KA14 20160002206',
    'https://api.dicebear.com/9.x/avataaars/svg?seed=Mahesh',
    'REJECTED', FALSE, NULL, 13.9299, 75.5681, 0, NULL
  )
ON CONFLICT (user_id) DO NOTHING;

-- 5. Sample Trips (Fare rule: ₹25 for 1.7km, ₹12/extra km, ₹2.5/5min wait, ₹2 >20kg luggage, ₹10/pax >3)
INSERT INTO trips (
  trip_ref, passenger_id, passenger_name, passenger_phone, driver_id,
  pickup_name, pickup_lat, pickup_lng, drop_name, drop_lat, drop_lng,
  distance_km, waiting_mins, luggage_kg, passenger_count,
  base_fare, extra_km_fare, waiting_fare, luggage_fare, extra_passenger_fare, total_fare, status
) VALUES
  (
    'SHV-TRP101',
    (SELECT id FROM users WHERE phone = '9900112201'), 'Ananya Kulkarni', '9900112201',
    (SELECT d.id FROM drivers d JOIN users u ON u.id = d.user_id WHERE u.phone = '9845001001'),
    'KSRTC Bus Stand Prepaid Counter', 13.9309, 75.5698,
    'McGann Hospital Main Gate Stand', 13.9360, 75.5663,
    2.20, 0, 5, 1, 25.00, 6.00, 0.00, 0.00, 0.00, 31.00, 'COMPLETED'
  ),
  (
    'SHV-TRP102',
    (SELECT id FROM users WHERE phone = '9900112202'), 'Karthik Bhat', '9900112202',
    (SELECT d.id FROM drivers d JOIN users u ON u.id = d.user_id WHERE u.phone = '9845001002'),
    'Shivamogga Town Railway Station', 13.9372, 75.5791,
    'Kuvempu University Main Gate Stand', 13.7327, 75.6327,
    28.70, 5, 25, 2, 25.00, 324.00, 2.50, 2.00, 0.00, 353.50, 'COMPLETED'
  ),
  (
    'SHV-TRP103',
    (SELECT id FROM users WHERE phone = '9900112203'), 'Deepa Hegde', '9900112203',
    (SELECT d.id FROM drivers d JOIN users u ON u.id = d.user_id WHERE u.phone = '9845001006'),
    'Durgigudi Main Circle Auto Stand', 13.9348, 75.5689,
    'Vinoba Nagar Market Stand', 13.9462, 75.5618,
    3.20, 10, 10, 4, 25.00, 18.00, 5.00, 0.00, 10.00, 58.00, 'ONGOING'
  ),
  (
    'SHV-TRP104',
    (SELECT id FROM users WHERE phone = '9900112201'), 'Ananya Kulkarni', '9900112201',
    (SELECT d.id FROM drivers d JOIN users u ON u.id = d.user_id WHERE u.phone = '9845001007'),
    'Gopi Circle Prepaid Auto Stand', 13.9316, 75.5675,
    'Sahyadri College Gate Auto Stand', 13.9221, 75.5668,
    1.50, 0, 0, 1, 25.00, 0.00, 0.00, 0.00, 0.00, 25.00, 'BOOKED'
  ),
  (
    'SHV-TRP105',
    (SELECT id FROM users WHERE phone = '9900112202'), 'Karthik Bhat', '9900112202',
    (SELECT d.id FROM drivers d JOIN users u ON u.id = d.user_id WHERE u.phone = '9845001001'),
    'Private Bus Stand Auto Stand', 13.9277, 75.5658,
    'Sagar Road Bus Stop Stand', 13.9395, 75.5582,
    4.70, 5, 18, 3, 25.00, 36.00, 2.50, 0.00, 0.00, 63.50, 'COMPLETED'
  )
ON CONFLICT (trip_ref) DO NOTHING;

-- 6. Sample Complaints (APP & QR Reports)
INSERT INTO complaints (
  complaint_ref, driver_id, trip_id, passenger_name, passenger_phone, category, description, source, status
) VALUES
  (
    'CMP-DEMO101',
    (SELECT d.id FROM drivers d JOIN users u ON u.id = d.user_id WHERE u.phone = '9845001001'),
    (SELECT id FROM trips WHERE trip_ref = 'SHV-TRP101'),
    'Ananya Kulkarni', '9900112201',
    'Overcharging / Asked Extra Money',
    'Asked ₹50 instead of the locked ₹31 prepaid receipt fare near McGann gate.',
    'APP', 'OPEN'
  ),
  (
    'CMP-DEMO102',
    (SELECT d.id FROM drivers d JOIN users u ON u.id = d.user_id WHERE u.phone = '9845001002'),
    (SELECT id FROM trips WHERE trip_ref = 'SHV-TRP102'),
    'Karthik Bhat', '9900112202',
    'Unsafe or Rash Driving',
    'Overspeeding near the highway turn toward Shankaraghatta.',
    'QR', 'REVIEWING'
  ),
  (
    'CMP-DEMO103',
    (SELECT d.id FROM drivers d JOIN users u ON u.id = d.user_id WHERE u.phone = '9845001006'),
    NULL,
    'Deepa Hegde', '9900112203',
    'Refusal of Service',
    'Refused a short prepaid trip from Durgigudi Circle during peak hours.',
    'QR', 'OPEN'
  ),
  (
    'CMP-DEMO104',
    (SELECT d.id FROM drivers d JOIN users u ON u.id = d.user_id WHERE u.phone = '9845001003'),
    NULL,
    'Anonymous', '',
    'Driver Photo / Identity Mismatch',
    'Scanned QR sticker showed a different driver photo than the person operating the auto.',
    'QR', 'RESOLVED'
  )
ON CONFLICT (complaint_ref) DO NOTHING;
