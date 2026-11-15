import React, { useState, useMemo, useEffect } from 'react';
import {
  FolderPlus,
  Search,
  Plus,
  Trash2,
  Edit2,
  Download,
  FileSpreadsheet,
  FileCode,
  Share2,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Server,
  Network,
  Cpu,
  Radio,
  CheckCircle2,
  X,
  Copy,
  Check,
  Activity,
  Layers,
  MapPin,
  Calendar,
  ExternalLink,
  ChevronDown,
  Terminal,
  Lock,
  Filter,
  CheckSquare,
  Sparkles,
} from 'lucide-react';
import { ToolId } from '../../types/network';
import { DeviceCategory, cleanMacAddress, analyzeMacAddress } from '../../data/ouiDatabase';

export type AssetLifecycleStatus =
  | 'Active Production'
  | 'In Maintenance'
  | 'Cold Spare'
  | 'End-of-Life / Decommissioned'
  | 'Pending Provisioning';

export type AssetCriticality = 'Tier 1 - Mission Critical' | 'Tier 2 - Business Operational' | 'Tier 3 - Non-Critical / Lab';

export interface EnterpriseAssetRecord {
  id: string;
  assetTag: string;
  hostname: string;
  vendorModel: string;
  serialNumber: string;
  chassisId?: string;
  macAddress: string;
  cleanMac: string;
  vendorName: string;
  deviceCategory: DeviceCategory;
  location: {
    building: string;
    room: string;
    rack: string;
    switchPort?: string;
  };
  network: {
    primaryIp: string;
    ipv6?: string;
    subnetMask: string;
    vlanId: number;
    vlanName?: string;
    managementProtocols: Array<'HTTPS' | 'SSH' | 'Telnet' | 'SNMP'>;
  };
  lifecycle: {
    status: AssetLifecycleStatus;
    criticality: AssetCriticality;
    firmwareOsVersion: string;
    warrantyExpiration?: string;
    endOfLifeDate?: string;
    complianceAuditStatus: 'Compliant' | 'Patch Required' | 'Vulnerable' | 'Audit Pending';
    lastAuditedDate: string;
  };
  assignedOwner?: string;
  tags: string[];
  notes?: string;
  addedAt: string;
  updatedAt: string;
}

// Initial NIST Baseline Assets for realistic out-of-the-box enterprise experience
const SEED_ENTERPRISE_ASSETS: EnterpriseAssetRecord[] = [
  {
    id: 'asset-01',
    assetTag: 'NET-SW01',
    hostname: 'core-sw01.dc1.corp',
    vendorModel: 'Cisco Catalyst 9300-48UXM',
    serialNumber: 'FCW2241L0PQ',
    chassisId: 'CAT9300-CH-01',
    macAddress: '00:00:0C:07:AC:01',
    cleanMac: '00000C07AC01',
    vendorName: 'Cisco Systems, Inc.',
    deviceCategory: 'Network Infrastructure',
    location: {
      building: 'HQ Main Campus - Bldg 1',
      room: 'MDF Server Room A-10',
      rack: 'Rack A-04, RU 24-26',
      switchPort: 'Patch Panel P1 / Uplink TenGig1/1/1',
    },
    network: {
      primaryIp: '192.168.1.1',
      subnetMask: '255.255.255.0 (/24)',
      vlanId: 10,
      vlanName: 'MGMT-INFRA',
      managementProtocols: ['HTTPS', 'SSH', 'SNMP'],
    },
    lifecycle: {
      status: 'Active Production',
      criticality: 'Tier 1 - Mission Critical',
      firmwareOsVersion: 'Cisco IOS-XE 17.9.4a',
      warrantyExpiration: '2028-11-30',
      complianceAuditStatus: 'Compliant',
      lastAuditedDate: '2026-11-01',
    },
    assignedOwner: 'Network Engineering',
    tags: ['Core', 'Catalyst', 'PoE+', 'Tier 1'],
    notes: 'Primary L3 core distribution switch serving Building 1 IDF closets.',
    addedAt: '2026-01-15',
    updatedAt: '2026-11-01',
  },
  {
    id: 'asset-02',
    assetTag: 'FW-EDG01',
    hostname: 'edge-gw01.security.corp',
    vendorModel: 'Fortinet FortiGate 100F',
    serialNumber: 'FG100FTK21008422',
    macAddress: '00:09:0F:78:22:90',
    cleanMac: '00090F782290',
    vendorName: 'Fortinet, Inc.',
    deviceCategory: 'Network Infrastructure',
    location: {
      building: 'HQ Main Campus - Bldg 1',
      room: 'MDF Server Room A-10',
      rack: 'Rack A-02, RU 40-41',
      switchPort: 'WAN1 / Primary Fiber ISP Hand-off',
    },
    network: {
      primaryIp: '192.168.1.254',
      subnetMask: '255.255.255.0 (/24)',
      vlanId: 1,
      vlanName: 'EDGE-GATEWAY',
      managementProtocols: ['HTTPS', 'SSH'],
    },
    lifecycle: {
      status: 'Active Production',
      criticality: 'Tier 1 - Mission Critical',
      firmwareOsVersion: 'FortiOS v7.4.3',
      warrantyExpiration: '2027-06-15',
      complianceAuditStatus: 'Compliant',
      lastAuditedDate: '2026-10-28',
    },
    assignedOwner: 'SecOps Team',
    tags: ['Firewall', 'Edge', 'IPsec', 'WAN'],
    notes: 'Perimeter firewall handling dual BGP multi-homed ISP connections.',
    addedAt: '2026-02-10',
    updatedAt: '2026-10-28',
  },
  {
    id: 'asset-03',
    assetTag: 'WLAN-AP01',
    hostname: 'ap-floor2-conf.corp',
    vendorModel: 'Ubiquiti UniFi U6 Enterprise',
    serialNumber: '788A20194B12',
    macAddress: 'FC:B6:98:4A:12:30',
    cleanMac: 'FCB6984A1230',
    vendorName: 'Ubiquiti Inc.',
    deviceCategory: 'Network Infrastructure',
    location: {
      building: 'Bldg 2 - Engineering Wing',
      room: 'Executive Boardroom 2B',
      rack: 'Ceiling Mount Grid #14',
      switchPort: 'IDF-2 Switch Port Gi1/0/18 (PoE+)',
    },
    network: {
      primaryIp: '192.168.1.50',
      subnetMask: '255.255.255.0 (/24)',
      vlanId: 30,
      vlanName: 'WLAN-CORPORATE',
      managementProtocols: ['HTTPS', 'SSH'],
    },
    lifecycle: {
      status: 'Active Production',
      criticality: 'Tier 2 - Business Operational',
      firmwareOsVersion: 'UniFi OS 3.2.12',
      complianceAuditStatus: 'Compliant',
      lastAuditedDate: '2026-11-05',
    },
    assignedOwner: 'IT Operations',
    tags: ['Wi-Fi 6E', 'Access Point', 'UniFi'],
    notes: 'Tri-band 6GHz enterprise AP serving conference and presentation rooms.',
    addedAt: '2026-04-12',
    updatedAt: '2026-11-05',
  },
  {
    id: 'asset-04',
    assetTag: 'SRV-ESX01',
    hostname: 'esx-node01.prod.corp',
    vendorModel: 'Dell PowerEdge R750',
    serialNumber: '8F92KZ3',
    macAddress: '00:50:56:AB:CD:EF',
    cleanMac: '005056ABCDEF',
    vendorName: 'VMware / Dell Inc.',
    deviceCategory: 'Storage / Server',
    location: {
      building: 'Datacenter Vault',
      room: 'DC-01 Cold Aisle',
      rack: 'Rack C-08, RU 12-14',
      switchPort: 'TOR Switch 01 Ports 10G-1 & 10G-2',
    },
    network: {
      primaryIp: '10.10.50.15',
      subnetMask: '255.255.255.0 (/24)',
      vlanId: 50,
      vlanName: 'HYPERVISOR-MGMT',
      managementProtocols: ['HTTPS', 'SSH'],
    },
    lifecycle: {
      status: 'In Maintenance',
      criticality: 'Tier 1 - Mission Critical',
      firmwareOsVersion: 'VMware ESXi 8.0 Update 2b',
      warrantyExpiration: '2029-01-20',
      complianceAuditStatus: 'Patch Required',
      lastAuditedDate: '2026-11-10',
    },
    assignedOwner: 'Systems Team',
    tags: ['Hypervisor', 'Dell', 'vSphere', 'Maintenance'],
    notes: 'Cluster host under scheduled firmware patch cycle for CVE mitigation.',
    addedAt: '2026-03-01',
    updatedAt: '2026-11-10',
  },
  {
    id: 'asset-05',
    assetTag: 'NET-SW99',
    hostname: 'legacy-sw01.lab.corp',
    vendorModel: 'Cisco Catalyst 2960-X',
    serialNumber: 'FOC1938S22A',
    macAddress: '00:1D:7E:88:99:AA',
    cleanMac: '001D7E8899AA',
    vendorName: 'Cisco Systems, Inc.',
    deviceCategory: 'Network Infrastructure',
    location: {
      building: 'Old Storage Annex',
      room: 'Storage Closet B',
      rack: 'Wall Bracket #2',
    },
    network: {
      primaryIp: '10.10.99.10',
      subnetMask: '255.255.255.0 (/24)',
      vlanId: 99,
      vlanName: 'LAB-ISOLATED',
      managementProtocols: ['Telnet', 'SSH'],
    },
    lifecycle: {
      status: 'End-of-Life / Decommissioned',
      criticality: 'Tier 3 - Non-Critical / Lab',
      firmwareOsVersion: 'Cisco IOS 15.2(7)E',
      endOfLifeDate: '2024-10-31',
      complianceAuditStatus: 'Vulnerable',
      lastAuditedDate: '2026-09-15',
    },
    assignedOwner: 'Lab Operations',
    tags: ['Legacy', 'EOL', 'Decommissioned'],
    notes: 'Past Cisco vulnerability support window. Retained strictly in isolated sandbox.',
    addedAt: '2025-05-18',
    updatedAt: '2026-09-15',
  },
];

interface AssetInventoryViewProps {
  onBack: () => void;
  onNavigateTool?: (toolId: ToolId, target?: string) => void;
}

export const AssetInventoryView: React.FC<AssetInventoryViewProps> = ({ onBack, onNavigateTool }) => {
  // Inventory state with localStorage persistence and seed migration
  const [assets, setAssets] = useState<EnterpriseAssetRecord[]>(() => {
    try {
      const saved = localStorage.getItem('nettoolkit_enterprise_asset_inventory');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return SEED_ENTERPRISE_ASSETS;
  });

  const persistAssets = (updated: EnterpriseAssetRecord[]) => {
    setAssets(updated);
    try {
      localStorage.setItem('nettoolkit_enterprise_asset_inventory', JSON.stringify(updated));
    } catch {}
  };

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [criticalityFilter, setCriticalityFilter] = useState<string>('all');
  const [vlanFilter, setVlanFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'criticality' | 'hostname' | 'ip' | 'updated'>('criticality');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Modal State for Create / Edit
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);

  // Form Fields
  const [formAssetTag, setFormAssetTag] = useState('');
  const [formHostname, setFormHostname] = useState('');
  const [formVendorModel, setFormVendorModel] = useState('');
  const [formSerialNumber, setFormSerialNumber] = useState('');
  const [formChassisId, setFormChassisId] = useState('');
  const [formMacAddress, setFormMacAddress] = useState('');
  const [formDeviceCategory, setFormDeviceCategory] = useState<DeviceCategory>('Network Infrastructure');
  const [formBuilding, setFormBuilding] = useState('HQ Main Campus');
  const [formRoom, setFormRoom] = useState('MDF Room 1');
  const [formRack, setFormRack] = useState('Rack A-01, RU 10');
  const [formSwitchPort, setFormSwitchPort] = useState('Gi1/0/1');
  const [formPrimaryIp, setFormPrimaryIp] = useState('');
  const [formSubnetMask, setFormSubnetMask] = useState('255.255.255.0 (/24)');
  const [formVlanId, setFormVlanId] = useState<number>(10);
  const [formVlanName, setFormVlanName] = useState('MGMT-VLAN');
  const [formStatus, setFormStatus] = useState<AssetLifecycleStatus>('Active Production');
  const [formCriticality, setFormCriticality] = useState<AssetCriticality>('Tier 1 - Mission Critical');
  const [formFirmware, setFormFirmware] = useState('');
  const [formCompliance, setFormCompliance] = useState<'Compliant' | 'Patch Required' | 'Vulnerable' | 'Audit Pending'>('Compliant');
  const [formOwner, setFormOwner] = useState('NetOps Team');
  const [formTags, setFormTags] = useState('Infrastructure, Core');
  const [formNotes, setFormNotes] = useState('');

  // Toast Notice
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Open modal for Create
  const handleOpenCreateModal = () => {
    setEditingAssetId(null);
    setFormAssetTag(`NET-${Math.floor(1000 + Math.random() * 9000)}`);
    setFormHostname('');
    setFormVendorModel('Cisco Catalyst 9300');
    setFormSerialNumber('');
    setFormChassisId('');
    setFormMacAddress('00:00:0C:07:AC:00');
    setFormDeviceCategory('Network Infrastructure');
    setFormBuilding('HQ Main Campus - Bldg 1');
    setFormRoom('MDF Server Room A-10');
    setFormRack('Rack A-01, RU 12');
    setFormSwitchPort('Gi1/0/1');
    setFormPrimaryIp('192.168.1.100');
    setFormSubnetMask('255.255.255.0 (/24)');
    setFormVlanId(10);
    setFormVlanName('MGMT-INFRA');
    setFormStatus('Active Production');
    setFormCriticality('Tier 1 - Mission Critical');
    setFormFirmware('v17.9.4a');
    setFormCompliance('Compliant');
    setFormOwner('NetOps Team');
    setFormTags('Core, Production');
    setFormNotes('');
    setModalOpen(true);
  };

  // Open modal for Edit
  const handleOpenEditModal = (asset: EnterpriseAssetRecord) => {
    setEditingAssetId(asset.id);
    setFormAssetTag(asset.assetTag);
    setFormHostname(asset.hostname);
    setFormVendorModel(asset.vendorModel);
    setFormSerialNumber(asset.serialNumber);
    setFormChassisId(asset.chassisId || '');
    setFormMacAddress(asset.macAddress);
    setFormDeviceCategory(asset.deviceCategory);
    setFormBuilding(asset.location.building);
    setFormRoom(asset.location.room);
    setFormRack(asset.location.rack);
    setFormSwitchPort(asset.location.switchPort || '');
    setFormPrimaryIp(asset.network.primaryIp);
    setFormSubnetMask(asset.network.subnetMask);
    setFormVlanId(asset.network.vlanId);
    setFormVlanName(asset.network.vlanName || '');
    setFormStatus(asset.lifecycle.status);
    setFormCriticality(asset.lifecycle.criticality);
    setFormFirmware(asset.lifecycle.firmwareOsVersion);
    setFormCompliance(asset.lifecycle.complianceAuditStatus);
    setFormOwner(asset.assignedOwner || '');
    setFormTags(asset.tags.join(', '));
    setFormNotes(asset.notes || '');
    setModalOpen(true);
  };

  // Save Asset (Create or Edit) with live api.maclookup.app v2 IEEE vendor resolution
  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanMacObj = cleanMacAddress(formMacAddress);
    let macAnalysis = analyzeMacAddress(formMacAddress);

    if (cleanMacObj.cleanHex.length >= 6) {
      try {
        const resp = await fetch('/api/mac/lookup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ mac: formMacAddress }),
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data?.ok && data?.result) {
            macAnalysis = data.result;
          }
        }
      } catch {
        // Keep local macAnalysis fallback
      }
    }

    const assetRecord: EnterpriseAssetRecord = {
      id: editingAssetId || `asset-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      assetTag: formAssetTag.trim() || `AST-${Date.now().toString().slice(-4)}`,
      hostname: formHostname.trim() || 'unnamed-host.local',
      vendorModel: formVendorModel.trim() || 'Generic Hardware',
      serialNumber: formSerialNumber.trim() || 'SN-UNKNOWN',
      chassisId: formChassisId.trim() || undefined,
      macAddress: cleanMacObj.colonFormat || formMacAddress.trim(),
      cleanMac: cleanMacObj.cleanHex,
      vendorName: macAnalysis.vendor || 'Unknown Vendor',
      deviceCategory: formDeviceCategory,
      location: {
        building: formBuilding.trim(),
        room: formRoom.trim(),
        rack: formRack.trim(),
        switchPort: formSwitchPort.trim() || undefined,
      },
      network: {
        primaryIp: formPrimaryIp.trim() || '127.0.0.1',
        subnetMask: formSubnetMask.trim(),
        vlanId: Number(formVlanId) || 1,
        vlanName: formVlanName.trim() || undefined,
        managementProtocols: ['HTTPS', 'SSH'],
      },
      lifecycle: {
        status: formStatus,
        criticality: formCriticality,
        firmwareOsVersion: formFirmware.trim() || 'N/A',
        complianceAuditStatus: formCompliance,
        lastAuditedDate: new Date().toISOString().slice(0, 10),
      },
      assignedOwner: formOwner.trim() || undefined,
      tags: formTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      notes: formNotes.trim() || undefined,
      addedAt: editingAssetId
        ? assets.find((a) => a.id === editingAssetId)?.addedAt || new Date().toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10),
      updatedAt: new Date().toISOString().slice(0, 10),
    };

    if (editingAssetId) {
      persistAssets(assets.map((a) => (a.id === editingAssetId ? assetRecord : a)));
      showToast(`Updated Asset ${assetRecord.assetTag} (${assetRecord.hostname})`);
    } else {
      persistAssets([assetRecord, ...assets]);
      showToast(`Registered New Asset ${assetRecord.assetTag}`);
    }

    setModalOpen(false);
  };

  // Delete Asset
  const handleDeleteAsset = (id: string, tag: string) => {
    if (confirm(`Remove asset ${tag} from NIST inventory?`)) {
      persistAssets(assets.filter((a) => a.id !== id));
      showToast(`Asset ${tag} removed`);
    }
  };

  // Summary Metrics Computation
  const metrics = useMemo(() => {
    const total = assets.length;
    const activeProduction = assets.filter((a) => a.lifecycle.status === 'Active Production').length;
    const inMaintenance = assets.filter((a) => a.lifecycle.status === 'In Maintenance').length;
    const coldSpare = assets.filter((a) => a.lifecycle.status === 'Cold Spare').length;
    const eolCount = assets.filter(
      (a) => a.lifecycle.status === 'End-of-Life / Decommissioned' || a.lifecycle.complianceAuditStatus === 'Vulnerable'
    ).length;
    const patchRequired = assets.filter((a) => a.lifecycle.complianceAuditStatus === 'Patch Required').length;

    // Unassigned MAC / LAA detection
    const unassignedOrLaa = assets.filter((a) => {
      const clean = a.cleanMac;
      if (!clean || clean.length < 6) return true;
      const byte0 = parseInt(clean.slice(0, 2), 16);
      return (byte0 & 0x02) === 0x02; // LAA / randomized
    }).length;

    // VLAN distribution
    const vlanMap: Record<number, { count: number; name?: string }> = {};
    assets.forEach((a) => {
      const vid = a.network.vlanId || 1;
      if (!vlanMap[vid]) {
        vlanMap[vid] = { count: 0, name: a.network.vlanName };
      }
      vlanMap[vid].count++;
    });

    const vlanList = Object.entries(vlanMap)
      .map(([id, info]) => ({ vlanId: Number(id), count: info.count, name: info.name }))
      .sort((a, b) => b.count - a.count);

    // NIST SP 800-128 Compliance Rate (assets with serial, firmware, and rack specified)
    const compliantCount = assets.filter(
      (a) =>
        a.serialNumber &&
        a.serialNumber !== 'SN-UNKNOWN' &&
        a.lifecycle.firmwareOsVersion &&
        a.location.rack &&
        a.lifecycle.complianceAuditStatus === 'Compliant'
    ).length;
    const complianceRate = total > 0 ? Math.round((compliantCount / total) * 100) : 100;

    return {
      total,
      activeProduction,
      inMaintenance,
      coldSpare,
      eolCount,
      patchRequired,
      unassignedOrLaa,
      vlanList,
      complianceRate,
    };
  }, [assets]);

  // Filtered & Sorted Assets
  const filteredAssets = useMemo(() => {
    return assets
      .filter((asset) => {
        // Status filter
        if (statusFilter !== 'all' && asset.lifecycle.status !== statusFilter) return false;

        // Criticality filter
        if (criticalityFilter !== 'all' && asset.lifecycle.criticality !== criticalityFilter) return false;

        // VLAN filter
        if (vlanFilter !== 'all' && String(asset.network.vlanId) !== vlanFilter) return false;

        // Search query
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchTag = asset.assetTag.toLowerCase().includes(q);
          const matchHost = asset.hostname.toLowerCase().includes(q);
          const matchModel = asset.vendorModel.toLowerCase().includes(q);
          const matchSerial = asset.serialNumber.toLowerCase().includes(q);
          const matchMac = asset.macAddress.toLowerCase().includes(q);
          const matchIp = asset.network.primaryIp.toLowerCase().includes(q);
          const matchLocation = `${asset.location.building} ${asset.location.room} ${asset.location.rack}`
            .toLowerCase()
            .includes(q);
          const matchTags = asset.tags.some((t) => t.toLowerCase().includes(q));

          return (
            matchTag ||
            matchHost ||
            matchModel ||
            matchSerial ||
            matchMac ||
            matchIp ||
            matchLocation ||
            matchTags
          );
        }

        return true;
      })
      .sort((a, b) => {
        let diff = 0;
        if (sortBy === 'criticality') {
          const rank = (c: AssetCriticality) => (c.startsWith('Tier 1') ? 1 : c.startsWith('Tier 2') ? 2 : 3);
          diff = rank(a.lifecycle.criticality) - rank(b.lifecycle.criticality);
        } else if (sortBy === 'hostname') {
          diff = a.hostname.localeCompare(b.hostname);
        } else if (sortBy === 'ip') {
          diff = a.network.primaryIp.localeCompare(b.network.primaryIp);
        } else if (sortBy === 'updated') {
          diff = (b.updatedAt || '').localeCompare(a.updatedAt || '');
        }
        return sortOrder === 'asc' ? diff : -diff;
      });
  }, [assets, statusFilter, criticalityFilter, vlanFilter, searchQuery, sortBy, sortOrder]);

  // Export CSV
  const handleExportCsv = () => {
    const headers = [
      'Asset_Tag',
      'Hostname',
      'Vendor_Model',
      'Serial_Number',
      'Chassis_ID',
      'MAC_Address',
      'Vendor_OUI',
      'Device_Category',
      'Primary_IPv4',
      'VLAN_ID',
      'VLAN_Name',
      'Building',
      'Room',
      'Rack_Position',
      'Switch_Port',
      'Lifecycle_Status',
      'Criticality_Tier',
      'Firmware_OS_Version',
      'Compliance_Status',
      'Owner_Team',
      'Tags',
      'Last_Audited',
    ];

    const rows = filteredAssets.map((a) => [
      `"${a.assetTag}"`,
      `"${a.hostname}"`,
      `"${a.vendorModel.replace(/"/g, '""')}"`,
      `"${a.serialNumber}"`,
      `"${a.chassisId || 'N/A'}"`,
      `"${a.macAddress}"`,
      `"${a.vendorName}"`,
      `"${a.deviceCategory}"`,
      `"${a.network.primaryIp}"`,
      a.network.vlanId,
      `"${a.network.vlanName || ''}"`,
      `"${a.location.building.replace(/"/g, '""')}"`,
      `"${a.location.room.replace(/"/g, '""')}"`,
      `"${a.location.rack.replace(/"/g, '""')}"`,
      `"${a.location.switchPort || ''}"`,
      `"${a.lifecycle.status}"`,
      `"${a.lifecycle.criticality}"`,
      `"${a.lifecycle.firmwareOsVersion}"`,
      `"${a.lifecycle.complianceAuditStatus}"`,
      `"${a.assignedOwner || ''}"`,
      `"${a.tags.join(', ')}"`,
      `"${a.lifecycle.lastAuditedDate}"`,
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nettoolkit_nist_asset_inventory_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('NIST Asset Register CSV Downloaded');
  };

  // Export JSON Report
  const handleExportJson = () => {
    const reportData = {
      project: 'NetToolkit Enterprise NIST SP 800-128 Asset Management Audit',
      generatedAt: new Date().toISOString(),
      standardsBaseline: 'NIST SP 800-128 / NIST SP 800-53 Rev 5 (CM-8 Configuration Management)',
      auditSummary: {
        totalAssets: metrics.total,
        activeProduction: metrics.activeProduction,
        inMaintenance: metrics.inMaintenance,
        coldSpare: metrics.coldSpare,
        endOfLifeFlagged: metrics.eolCount,
        patchRequired: metrics.patchRequired,
        complianceRatePercent: metrics.complianceRate,
        vlanSegmentations: metrics.vlanList,
      },
      assetInventory: filteredAssets,
    };

    const blob = new Blob([JSON.stringify(reportData, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nettoolkit_nist_audit_report_${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('NIST Audit JSON Report Downloaded');
  };

  // Copy Markdown Table
  const handleCopyMarkdown = () => {
    const lines = [
      `# NIST SP 800-128 Hardware Asset Management Inventory`,
      `*Generated by NetToolkit Enterprise on ${new Date().toLocaleString()}*`,
      ``,
      `### Executive Compliance Summary`,
      `- **Total Registered Assets**: ${metrics.total}`,
      `- **Active Production**: ${metrics.activeProduction}`,
      `- **EOL / Decommission Warnings**: ${metrics.eolCount}`,
      `- **NIST Baseline Compliance Rate**: ${metrics.complianceRate}%`,
      ``,
      `| Asset Tag | Hostname | Model | Serial # | MAC Address | IP / VLAN | Location | Status | Criticality | Firmware |`,
      `| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |`,
    ];

    filteredAssets.forEach((a) => {
      lines.push(
        `| \`${a.assetTag}\` | **${a.hostname}** | ${a.vendorModel} | \`${a.serialNumber}\` | \`${a.macAddress}\` | ${a.network.primaryIp} (VLAN ${a.network.vlanId}) | ${a.location.building} / ${a.location.rack} | ${a.lifecycle.status} | ${a.lifecycle.criticality.split(' - ')[0]} | \`${a.lifecycle.firmwareOsVersion}\` |`
      );
    });

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(lines.join('\n'));
      showToast('Markdown Inventory Summary Copied to Clipboard');
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-[#07070d] text-slate-100 select-none overflow-hidden">
      {/* INVENTORY SUB-TOOLBAR */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-[#0d0d17] border-b border-white/5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 font-mono uppercase shrink-0">
            NIST SP 800-128
          </span>
          <span className="text-[11px] text-slate-400 font-mono truncate">
            CMDB · Lifecycle · VLAN Mapping
          </span>
        </div>

        {/* Global Export Suite */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={handleExportCsv}
            className="px-2.5 py-1.5 rounded-xl bg-[#141424] hover:bg-[#1c1c34] border border-white/10 text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
            title="Export CSV Register"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden sm:inline">CSV Register</span>
          </button>

          <button
            onClick={handleExportJson}
            className="px-2.5 py-1.5 rounded-xl bg-[#141424] hover:bg-[#1c1c34] border border-white/10 text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
            title="Export JSON Audit Report"
          >
            <FileCode className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden sm:inline">JSON Audit</span>
          </button>

          <button
            onClick={handleCopyMarkdown}
            className="px-2 py-1.5 rounded-xl bg-[#141424] hover:bg-[#1c1c34] border border-white/10 text-slate-300 text-xs flex items-center gap-1 transition-all cursor-pointer"
            title="Copy Markdown Summary to Clipboard"
          >
            <Share2 className="w-3.5 h-3.5 text-purple-400" />
          </button>

          <button
            onClick={handleOpenCreateModal}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-1.5 shadow-sm transition-all cursor-pointer ml-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Asset</span>
          </button>
        </div>
      </div>

      {/* TOAST NOTICE */}
      {toastMessage && (
        <div className="bg-emerald-950/90 border-b border-emerald-500/30 px-4 py-1.5 text-xs text-emerald-200 flex items-center justify-between font-mono animate-fadeIn">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>{toastMessage}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="text-slate-400 hover:text-white">
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* MAIN CONTAINER */}
      <div className="flex-1 flex flex-col p-4 space-y-4 overflow-hidden">
        {/* COMPLIANCE & AUDIT SUMMARY DASHBOARD */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 shrink-0">
          {/* Card 1: Active Production */}
          <div className="p-3 rounded-2xl bg-gradient-to-br from-[#0e161c] to-[#0a1014] border border-emerald-500/30 shadow-md space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono uppercase">
              <span>Active Assets</span>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <div className="text-2xl font-bold font-mono text-white flex items-baseline gap-1.5">
              <span>{metrics.activeProduction}</span>
              <span className="text-xs text-slate-500 font-normal">/ {metrics.total} Total</span>
            </div>
            <div className="text-[10px] text-emerald-400/90 font-mono">
              {metrics.inMaintenance} in Maintenance · {metrics.coldSpare} Spares
            </div>
          </div>

          {/* Card 2: EOL & Vulnerabilities */}
          <div
            className={`p-3 rounded-2xl border shadow-md space-y-1 ${
              metrics.eolCount > 0
                ? 'bg-gradient-to-br from-[#200e12] to-[#14080a] border-rose-500/40 text-rose-200'
                : 'bg-[#0d0d17] border-white/10 text-slate-300'
            }`}
          >
            <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono uppercase">
              <span>EOL &amp; Vulnerable</span>
              <AlertTriangle className={`w-3.5 h-3.5 ${metrics.eolCount > 0 ? 'text-rose-400' : 'text-slate-500'}`} />
            </div>
            <div className="text-2xl font-bold font-mono text-white">{metrics.eolCount}</div>
            <div className="text-[10px] text-rose-400 font-mono">
              {metrics.patchRequired} Assets Need Patching
            </div>
          </div>

          {/* Card 3: NIST Compliance Health */}
          <div className="p-3 rounded-2xl bg-[#0e0e1a] border border-cyan-500/30 shadow-md space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono uppercase">
              <span>NIST Baseline</span>
              <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
            </div>
            <div className="text-2xl font-bold font-mono text-cyan-300">{metrics.complianceRate}%</div>
            <div className="text-[10px] text-slate-400 font-mono">Serial, Firmware &amp; Rack Valid</div>
          </div>

          {/* Card 4: MAC / LAA Anomalies */}
          <div className="p-3 rounded-2xl bg-[#0e0e1a] border border-white/10 shadow-md space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono uppercase">
              <span>Randomized MACs</span>
              <Radio className="w-3.5 h-3.5 text-amber-400" />
            </div>
            <div className="text-2xl font-bold font-mono text-amber-300">{metrics.unassignedOrLaa}</div>
            <div className="text-[10px] text-slate-400 font-mono">LAA / Software Interfaces</div>
          </div>

          {/* Card 5: VLAN Distribution */}
          <div className="p-3 rounded-2xl bg-[#0e0e1a] border border-white/10 shadow-md space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono uppercase">
              <span>VLAN Segments</span>
              <Network className="w-3.5 h-3.5 text-purple-400" />
            </div>
            <div className="text-2xl font-bold font-mono text-purple-300">{metrics.vlanList.length}</div>
            <div className="text-[10px] text-slate-400 font-mono truncate">
              Top: VLAN {metrics.vlanList[0]?.vlanId || 1} ({metrics.vlanList[0]?.count || 0})
            </div>
          </div>
        </div>

        {/* VLAN DISTRIBUTION QUICK PILLS */}
        <div className="flex items-center gap-1.5 overflow-x-auto text-[10px] font-mono pb-0.5 shrink-0">
          <span className="text-slate-500 font-sans uppercase font-bold text-[9px] mr-1 shrink-0">
            VLAN Distribution:
          </span>
          <button
            onClick={() => setVlanFilter('all')}
            className={`px-2 py-0.5 rounded-full border cursor-pointer transition-all ${
              vlanFilter === 'all'
                ? 'bg-purple-600/40 text-purple-200 border-purple-500/50 font-bold'
                : 'bg-white/5 border-white/5 text-slate-400 hover:text-slate-200'
            }`}
          >
            All VLANs ({metrics.total})
          </button>
          {metrics.vlanList.map((v) => (
            <button
              key={v.vlanId}
              onClick={() => setVlanFilter(String(v.vlanId))}
              className={`px-2 py-0.5 rounded-full border whitespace-nowrap cursor-pointer transition-all ${
                vlanFilter === String(v.vlanId)
                  ? 'bg-cyan-600/40 text-cyan-200 border-cyan-500/50 font-bold'
                  : 'bg-white/5 border-white/5 text-slate-300 hover:text-white'
              }`}
            >
              VLAN {v.vlanId} {v.name ? `(${v.name})` : ''}: {v.count}
            </button>
          ))}
        </div>

        {/* SEARCH & FILTERS BAR */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center bg-[#0e0e1a] px-3 py-1.5 rounded-xl border border-white/10 flex-1 max-w-md shadow-inner">
            <Search className="w-3.5 h-3.5 text-slate-500 mr-2 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by Hostname, IP, MAC, Serial, Model, Building, Tag..."
              className="bg-transparent text-xs text-white outline-none w-full placeholder:text-slate-600"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} className="text-slate-500 hover:text-slate-300 p-0.5">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-[#0e0e1a] text-slate-300 text-xs px-2.5 py-1.5 rounded-xl border border-white/10 outline-none cursor-pointer"
            >
              <option value="all">Status: All Lifecycles</option>
              <option value="Active Production">Active Production</option>
              <option value="In Maintenance">In Maintenance</option>
              <option value="Cold Spare">Cold Spare</option>
              <option value="End-of-Life / Decommissioned">EOL / Decommissioned</option>
              <option value="Pending Provisioning">Pending Provisioning</option>
            </select>

            {/* Criticality Filter */}
            <select
              value={criticalityFilter}
              onChange={(e) => setCriticalityFilter(e.target.value)}
              className="bg-[#0e0e1a] text-slate-300 text-xs px-2.5 py-1.5 rounded-xl border border-white/10 outline-none cursor-pointer"
            >
              <option value="all">Tier: All Criticalities</option>
              <option value="Tier 1 - Mission Critical">Tier 1 - Mission Critical</option>
              <option value="Tier 2 - Business Operational">Tier 2 - Operational</option>
              <option value="Tier 3 - Non-Critical / Lab">Tier 3 - Non-Critical</option>
            </select>

            {/* Sort Dropdown */}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-[#0e0e1a] text-slate-300 text-xs px-2.5 py-1.5 rounded-xl border border-white/10 outline-none cursor-pointer"
            >
              <option value="criticality">Sort by Criticality</option>
              <option value="hostname">Sort by Hostname</option>
              <option value="ip">Sort by IP Address</option>
              <option value="updated">Sort by Last Audited</option>
            </select>

            <button
              onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
              className="px-2.5 py-1.5 rounded-xl bg-[#0e0e1a] border border-white/10 text-slate-300 text-xs font-mono cursor-pointer hover:bg-white/5"
              title="Toggle Ascending / Descending"
            >
              {sortOrder.toUpperCase()}
            </button>
          </div>
        </div>

        {/* INVENTORY DATA TABLE */}
        <div className="flex-1 overflow-y-auto rounded-2xl border border-white/10 bg-[#0a0a14] shadow-xl">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#0e0e1a] text-slate-400 font-mono text-[10px] uppercase border-b border-white/5 sticky top-0 z-10">
              <tr>
                <th className="p-3">Asset Tag &amp; Hostname</th>
                <th className="p-3">Hardware Model &amp; Serial</th>
                <th className="p-3">Physical Location</th>
                <th className="p-3">Network &amp; VLAN</th>
                <th className="p-3">Lifecycle &amp; Compliance</th>
                <th className="p-3 text-right">Diagnostic Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 font-sans">
              {filteredAssets.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-16 text-slate-500 font-mono text-xs">
                    <FolderPlus className="w-10 h-10 mx-auto text-slate-600 stroke-[1.5] mb-2" />
                    <span>No enterprise assets match the selected filter criteria.</span>
                  </td>
                </tr>
              ) : (
                filteredAssets.map((asset) => {
                  const isEol = asset.lifecycle.status === 'End-of-Life / Decommissioned';
                  const isMaintenance = asset.lifecycle.status === 'In Maintenance';
                  const isTier1 = asset.lifecycle.criticality.startsWith('Tier 1');

                  return (
                    <tr
                      key={asset.id}
                      className="hover:bg-white/5 transition-colors group"
                    >
                      {/* Asset Tag & Hostname */}
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-cyan-300 bg-cyan-950/60 px-1.5 py-0.5 rounded border border-cyan-500/30 text-[10px]">
                            {asset.assetTag}
                          </span>
                          <span
                            className={`px-1.5 py-0.2 rounded text-[9px] font-mono uppercase ${
                              isTier1
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30 font-bold'
                                : asset.lifecycle.criticality.startsWith('Tier 2')
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {asset.lifecycle.criticality.split(' - ')[0]}
                          </span>
                        </div>
                        <div className="font-bold text-white text-sm mt-1">{asset.hostname}</div>
                        <div className="text-[10px] text-slate-400 flex items-center gap-1.5 mt-0.5 font-mono">
                          <span>{asset.vendorName}</span>
                          <span>·</span>
                          <span className="text-slate-500">{asset.deviceCategory}</span>
                        </div>
                      </td>

                      {/* Hardware Model & Serial */}
                      <td className="p-3 font-mono">
                        <div className="font-semibold text-slate-200 text-xs">{asset.vendorModel}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          SN: <strong className="text-cyan-300">{asset.serialNumber}</strong>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          MAC: {asset.macAddress}
                        </div>
                      </td>

                      {/* Physical Location */}
                      <td className="p-3 text-xs">
                        <div className="flex items-center gap-1 text-slate-200 font-medium">
                          <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
                          <span className="truncate max-w-[160px]">{asset.location.building}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                          {asset.location.room} · {asset.location.rack}
                        </div>
                        {asset.location.switchPort && (
                          <div className="text-[10px] text-cyan-400 font-mono mt-0.5">
                            Port: {asset.location.switchPort}
                          </div>
                        )}
                      </td>

                      {/* Network & VLAN */}
                      <td className="p-3 font-mono">
                        <div className="font-bold text-slate-100 text-xs flex items-center gap-1.5">
                          <span>{asset.network.primaryIp}</span>
                          <button
                            onClick={() => {
                              if (navigator.clipboard) navigator.clipboard.writeText(asset.network.primaryIp);
                              showToast(`Copied ${asset.network.primaryIp}`);
                            }}
                            className="text-slate-500 hover:text-cyan-300 p-0.5 cursor-pointer"
                            title="Copy IP"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="text-[10px] text-purple-300 font-semibold mt-0.5">
                          VLAN {asset.network.vlanId}
                          {asset.network.vlanName ? ` (${asset.network.vlanName})` : ''}
                        </div>
                        <div className="text-[10px] text-slate-500">{asset.network.subnetMask}</div>
                      </td>

                      {/* Lifecycle & Compliance */}
                      <td className="p-3">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isEol ? 'bg-rose-500' : isMaintenance ? 'bg-amber-400' : 'bg-emerald-400'
                            }`}
                          />
                          <span
                            className={`text-[10px] font-mono font-bold uppercase ${
                              isEol ? 'text-rose-400' : isMaintenance ? 'text-amber-300' : 'text-emerald-300'
                            }`}
                          >
                            {asset.lifecycle.status}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-300 mt-1">
                          FW: <span className="text-cyan-300">{asset.lifecycle.firmwareOsVersion}</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                          Compliance:{' '}
                          <span
                            className={
                              asset.lifecycle.complianceAuditStatus === 'Compliant'
                                ? 'text-emerald-400'
                                : asset.lifecycle.complianceAuditStatus === 'Patch Required'
                                ? 'text-amber-400 font-bold'
                                : 'text-rose-400 font-bold'
                            }
                          >
                            {asset.lifecycle.complianceAuditStatus}
                          </span>
                        </div>
                      </td>

                      {/* Diagnostic Action Toolbar */}
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* TLS Inspector */}
                          {onNavigateTool && (
                            <button
                              onClick={() => onNavigateTool('tls', asset.network.primaryIp || asset.hostname)}
                              className="p-1.5 rounded-lg bg-[#141424] hover:bg-rose-950/60 border border-white/5 hover:border-rose-500/30 text-rose-300 transition-colors cursor-pointer"
                              title={`Inspect TLS on ${asset.network.primaryIp}`}
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* Telnet Session */}
                          {onNavigateTool && (
                            <button
                              onClick={() => onNavigateTool('telnet', asset.network.primaryIp || asset.hostname)}
                              className="p-1.5 rounded-lg bg-[#141424] hover:bg-amber-950/60 border border-white/5 hover:border-amber-500/30 text-amber-300 transition-colors cursor-pointer"
                              title={`Launch Telnet management session to ${asset.network.primaryIp}`}
                            >
                              <Radio className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* SSH Terminal */}
                          {onNavigateTool && (
                            <button
                              onClick={() => onNavigateTool('ssh', asset.network.primaryIp || asset.hostname)}
                              className="p-1.5 rounded-lg bg-[#141424] hover:bg-emerald-950/60 border border-white/5 hover:border-emerald-500/30 text-emerald-300 transition-colors cursor-pointer"
                              title={`Open SSH terminal session to ${asset.network.primaryIp}`}
                            >
                              <Terminal className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* MAC Lookup */}
                          {onNavigateTool && (
                            <button
                              onClick={() => onNavigateTool('mac', asset.macAddress)}
                              className="p-1.5 rounded-lg bg-[#141424] hover:bg-cyan-950/60 border border-white/5 hover:border-cyan-500/30 text-cyan-300 transition-colors cursor-pointer"
                              title={`Lookup MAC OUI for ${asset.macAddress}`}
                            >
                              <Cpu className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* Ping Target */}
                          {onNavigateTool && (
                            <button
                              onClick={() => onNavigateTool('ping', asset.network.primaryIp)}
                              className="p-1.5 rounded-lg bg-[#141424] hover:bg-purple-950/60 border border-white/5 hover:border-purple-500/30 text-purple-300 transition-colors cursor-pointer"
                              title={`Ping ${asset.network.primaryIp}`}
                            >
                              <Activity className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* Edit Modal */}
                          <button
                            onClick={() => handleOpenEditModal(asset)}
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 transition-colors cursor-pointer ml-1"
                            title="Edit Asset Configuration"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          {/* Delete */}
                          <button
                            onClick={() => handleDeleteAsset(asset.id, asset.assetTag)}
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-950/60 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
                            title="Delete Asset"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* MODAL: COMPREHENSIVE NIST ASSET RECORD FORM */}
      {/* ==================================================================== */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-[#10101f] border border-cyan-500/30 w-full max-w-3xl rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 my-auto max-h-[92vh] flex flex-col animate-fadeIn">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-white/5 pb-3.5 shrink-0">
              <div className="flex items-center gap-2.5">
                <FolderPlus className="w-5 h-5 text-cyan-400" />
                <div>
                  <h3 className="font-bold text-white text-base">
                    {editingAssetId ? `Edit Asset: ${formAssetTag}` : 'Register New NIST Hardware Asset'}
                  </h3>
                  <p className="text-[11px] text-slate-400 font-mono">
                    NIST SP 800-128 Configuration Baseline &amp; Hardware Lifecycle Registry
                  </p>
                </div>
              </div>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form Scrollable Body */}
            <form onSubmit={handleSaveAsset} className="flex-1 overflow-y-auto space-y-4 pr-1 text-xs">
              {/* SECTION 1: HARDWARE & ASSET IDENTIFICATION */}
              <div className="bg-[#090913] p-4 rounded-2xl border border-white/5 space-y-3">
                <div className="font-bold text-white text-xs uppercase tracking-wider flex items-center gap-2 text-cyan-400">
                  <Cpu className="w-4 h-4" />
                  <span>Hardware &amp; Chassis Identification</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">Asset Tag / Barcode ID *</label>
                    <input
                      type="text"
                      required
                      value={formAssetTag}
                      onChange={(e) => setFormAssetTag(e.target.value)}
                      placeholder="e.g. NET-SW01, SRV-108"
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-white font-mono outline-none focus:border-cyan-500/50"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">Hostname / FQDN *</label>
                    <input
                      type="text"
                      required
                      value={formHostname}
                      onChange={(e) => setFormHostname(e.target.value)}
                      placeholder="e.g. core-sw01.dc1.corp"
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-white font-mono outline-none focus:border-cyan-500/50"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">Vendor &amp; Model *</label>
                    <input
                      type="text"
                      required
                      value={formVendorModel}
                      onChange={(e) => setFormVendorModel(e.target.value)}
                      placeholder="e.g. Cisco Catalyst 9300-48UXM"
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-white outline-none focus:border-cyan-500/50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">Serial Number (Chassis SN) *</label>
                    <input
                      type="text"
                      required
                      value={formSerialNumber}
                      onChange={(e) => setFormSerialNumber(e.target.value)}
                      placeholder="e.g. FCW2241L0PQ"
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-cyan-300 font-mono outline-none focus:border-cyan-500/50 uppercase"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">Chassis / Base ID (Optional)</label>
                    <input
                      type="text"
                      value={formChassisId}
                      onChange={(e) => setFormChassisId(e.target.value)}
                      placeholder="e.g. CAT9300-CH-01"
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-white font-mono outline-none focus:border-cyan-500/50 uppercase"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">Device Category</label>
                    <select
                      value={formDeviceCategory}
                      onChange={(e) => setFormDeviceCategory(e.target.value as DeviceCategory)}
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-slate-200 outline-none cursor-pointer"
                    >
                      <option value="Network Infrastructure">Network Infrastructure (Switch, Router, FW)</option>
                      <option value="Storage / Server">Storage / Server (Rackmount, NAS, SAN)</option>
                      <option value="Virtual Interface / Hypervisor">Virtual Interface / Hypervisor (VMware, KVM)</option>
                      <option value="Client / Workstation">Client / Workstation (PC, Mac, Laptop)</option>
                      <option value="IoT / Embedded">IoT / Embedded (SBC, Raspberry Pi, Sensor)</option>
                      <option value="Smart Home / Media">Smart Home / Media (AP, Camera, Display)</option>
                      <option value="Industrial / Automotive">Industrial / Automotive (PLC, SCADA)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* SECTION 2: PHYSICAL LOCATION (NIST SP 800-128 CM-8) */}
              <div className="bg-[#090913] p-4 rounded-2xl border border-white/5 space-y-3">
                <div className="font-bold text-white text-xs uppercase tracking-wider flex items-center gap-2 text-emerald-400">
                  <MapPin className="w-4 h-4" />
                  <span>Physical Deployment Location (Facility &amp; Rack)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">Building / Facility Name *</label>
                    <input
                      type="text"
                      required
                      value={formBuilding}
                      onChange={(e) => setFormBuilding(e.target.value)}
                      placeholder="e.g. HQ Main Campus - Bldg 1"
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-white outline-none focus:border-emerald-500/50"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">Room / IDF / MDF Closet *</label>
                    <input
                      type="text"
                      required
                      value={formRoom}
                      onChange={(e) => setFormRoom(e.target.value)}
                      placeholder="e.g. MDF Server Room A-10"
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-white outline-none focus:border-emerald-500/50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">Rack Number &amp; RU Position *</label>
                    <input
                      type="text"
                      required
                      value={formRack}
                      onChange={(e) => setFormRack(e.target.value)}
                      placeholder="e.g. Rack A-04, RU 24-26"
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-white font-mono outline-none focus:border-emerald-500/50"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">Switch Port / Patch Panel ID</label>
                    <input
                      type="text"
                      value={formSwitchPort}
                      onChange={(e) => setFormSwitchPort(e.target.value)}
                      placeholder="e.g. Patch Panel P1 / Port Gi1/0/24"
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-white font-mono outline-none focus:border-emerald-500/50"
                    />
                  </div>
                </div>
              </div>

              {/* SECTION 3: NETWORK ASSOCIATION & ADDRESSING */}
              <div className="bg-[#090913] p-4 rounded-2xl border border-white/5 space-y-3">
                <div className="font-bold text-white text-xs uppercase tracking-wider flex items-center gap-2 text-purple-400">
                  <Network className="w-4 h-4" />
                  <span>Network Association &amp; Segmentation</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">Primary IPv4 Management IP *</label>
                    <input
                      type="text"
                      required
                      value={formPrimaryIp}
                      onChange={(e) => setFormPrimaryIp(e.target.value)}
                      placeholder="192.168.1.1 or 10.10.10.1"
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-cyan-300 font-mono outline-none focus:border-purple-500/50 font-bold"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">MAC Address (Base OUI) *</label>
                    <input
                      type="text"
                      required
                      value={formMacAddress}
                      onChange={(e) => setFormMacAddress(e.target.value)}
                      placeholder="00:00:0C:07:AC:01"
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-purple-300 font-mono outline-none focus:border-purple-500/50 uppercase"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">Subnet Assignment / Mask</label>
                    <input
                      type="text"
                      value={formSubnetMask}
                      onChange={(e) => setFormSubnetMask(e.target.value)}
                      placeholder="255.255.255.0 (/24)"
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-white font-mono outline-none focus:border-purple-500/50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">VLAN ID (1 - 4094) *</label>
                    <input
                      type="number"
                      min={1}
                      max={4094}
                      required
                      value={formVlanId}
                      onChange={(e) => setFormVlanId(Number(e.target.value))}
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-white font-mono outline-none focus:border-purple-500/50"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">VLAN Name / Purpose</label>
                    <input
                      type="text"
                      value={formVlanName}
                      onChange={(e) => setFormVlanName(e.target.value)}
                      placeholder="e.g. MGMT-INFRA, DATA-USERS, VOICE"
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-white font-mono outline-none focus:border-purple-500/50"
                    />
                  </div>
                </div>
              </div>

              {/* SECTION 4: LIFECYCLE & NIST COMPLIANCE AUDITING */}
              <div className="bg-[#090913] p-4 rounded-2xl border border-white/5 space-y-3">
                <div className="font-bold text-white text-xs uppercase tracking-wider flex items-center gap-2 text-amber-400">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Lifecycle Management &amp; Compliance Audit (NIST SP 800-53)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">Lifecycle Status *</label>
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as AssetLifecycleStatus)}
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-slate-200 outline-none cursor-pointer"
                    >
                      <option value="Active Production">Active Production</option>
                      <option value="In Maintenance">In Maintenance</option>
                      <option value="Cold Spare">Cold Spare</option>
                      <option value="End-of-Life / Decommissioned">End-of-Life / Decommissioned</option>
                      <option value="Pending Provisioning">Pending Provisioning</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">Criticality Tier *</label>
                    <select
                      value={formCriticality}
                      onChange={(e) => setFormCriticality(e.target.value as AssetCriticality)}
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-slate-200 outline-none cursor-pointer"
                    >
                      <option value="Tier 1 - Mission Critical">Tier 1 - Mission Critical</option>
                      <option value="Tier 2 - Business Operational">Tier 2 - Business Operational</option>
                      <option value="Tier 3 - Non-Critical / Lab">Tier 3 - Non-Critical / Lab</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">Compliance Audit Status</label>
                    <select
                      value={formCompliance}
                      onChange={(e) => setFormCompliance(e.target.value as any)}
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-slate-200 outline-none cursor-pointer"
                    >
                      <option value="Compliant">Compliant</option>
                      <option value="Patch Required">Patch Required</option>
                      <option value="Vulnerable">Vulnerable / EOL</option>
                      <option value="Audit Pending">Audit Pending</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">Firmware / Operating System Version *</label>
                    <input
                      type="text"
                      required
                      value={formFirmware}
                      onChange={(e) => setFormFirmware(e.target.value)}
                      placeholder="e.g. Cisco IOS-XE 17.9.4a, FortiOS 7.4.3"
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-cyan-300 font-mono outline-none focus:border-amber-500/50"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1 font-mono text-[11px]">Assigned Custodian / Owner Team</label>
                    <input
                      type="text"
                      value={formOwner}
                      onChange={(e) => setFormOwner(e.target.value)}
                      placeholder="e.g. Network Engineering, SecOps"
                      className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-white outline-none focus:border-amber-500/50"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-slate-400 block mb-1 font-mono text-[11px]">Asset Tags (Comma separated)</label>
                  <input
                    type="text"
                    value={formTags}
                    onChange={(e) => setFormTags(e.target.value)}
                    placeholder="Core, Distribution, PoE+, Datacenter"
                    className="w-full bg-[#121223] border border-white/10 rounded-xl px-3 py-2 text-white outline-none focus:border-amber-500/50"
                  />
                </div>

                <div>
                  <label className="text-slate-400 block mb-1 font-mono text-[11px]">Audit Notes &amp; Configuration Remarks</label>
                  <textarea
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Enter configuration notes, maintenance window requirements, or serial chassis history..."
                    rows={2}
                    className="w-full bg-[#121223] border border-white/10 rounded-xl p-2.5 text-white outline-none resize-none focus:border-amber-500/50"
                  />
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/5 shrink-0">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs shadow-md cursor-pointer flex items-center gap-2"
                >
                  <Check className="w-4 h-4" />
                  <span>{editingAssetId ? 'Update Asset Record' : 'Save Asset Record'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
