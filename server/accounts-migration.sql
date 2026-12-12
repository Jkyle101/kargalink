-- Remove only the original, unused sample driver records. Retain real accounts/history.
DELETE d FROM drivers d
WHERE d.user_id IS NULL
 AND ((d.id=1 AND d.name='Juan Dela Cruz' AND d.phone='0917 555 0101')
   OR (d.id=2 AND d.name='Marco Santos' AND d.phone='0917 555 0102')
   OR (d.id=3 AND d.name='Andres Reyes' AND d.phone='0917 555 0103')
   OR (d.id=4 AND d.name='Paolo Garcia' AND d.phone='0917 555 0104'))
 AND NOT EXISTS (SELECT 1 FROM trips t WHERE t.driver_id=d.id)
 AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.driver_id=d.id)
 AND NOT EXISTS (SELECT 1 FROM sms_messages m WHERE m.driver_id=d.id)
 AND NOT EXISTS (SELECT 1 FROM truck_assignments a WHERE a.driver_id=d.id);
