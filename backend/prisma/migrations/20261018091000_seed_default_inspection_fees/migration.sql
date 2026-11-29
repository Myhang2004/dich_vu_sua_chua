UPDATE `device_types`
SET `inspection_fee` = CASE `name`
    WHEN 'Máy lạnh' THEN 70000.00
    WHEN 'Máy giặt' THEN 60000.00
    WHEN 'Tủ lạnh' THEN 80000.00
    WHEN 'Bình nóng lạnh' THEN 50000.00
    ELSE `inspection_fee`
END
WHERE `name` IN ('Máy lạnh', 'Máy giặt', 'Tủ lạnh', 'Bình nóng lạnh');
