import React, { useState, useEffect } from 'react';
import {
	Card, Button, Form, Input, Upload, Typography, Select,
	Space, Table, message, Steps, DatePicker, Result, Divider
} from 'antd';
import {
	UploadOutlined, PlusOutlined, DeleteOutlined,
	CloudUploadOutlined, SafetyCertificateOutlined,
	UserOutlined, LockOutlined, MailOutlined
} from '@ant-design/icons';
import { v4 as uuid } from "uuid";
import axios from 'axios';

const isStandalonePortal = window.location.hostname.includes('admin-portal-web') || window.location.hostname.includes('supplier-portal-web');
axios.defaults.baseURL = isStandalonePortal
	? 'https://dev-tum42-mc1bdzza-dev-schwarz-supplier-management-system-srv.cfapps.eu30.hana.ondemand.com'
	: '';

const backendPublicBaseUrl = axios.defaults.baseURL || `${window.location.protocol}//${window.location.host}`;
const schwarzLogoUrl = `${backendPublicBaseUrl}/schwarz-logo/SchwarzDigits_Logo_primary_horizontal_pos_RGB.png`;

const { Title, Text } = Typography;
const { Step } = Steps;
const { Option } = Select;

function App() {
	const [isVerified, setIsVerified] = useState(false);
	const [isLocked, setIsLocked] = useState(false);
	const [verifiedSupplierName, setVerifiedSupplierName] = useState('');
	const [verifiedEmail, setVerifiedEmail] = useState('');
	const [verifiedCode, setVerifiedCode] = useState('');

	const [currentStep, setCurrentStep] = useState(0);
	const [fileList, setFileList] = useState([]);
	const [items, setItems] = useState([
		{ key: Date.now(), goodsName: '', quantity: '', unit: '' }
	]);
	const [uploading, setUploading] = useState(false);
	const [form] = Form.useForm();
	const [loginForm] = Form.useForm();
	const [isLinkInvalid, setIsLinkInvalid] = useState(false);
	const [linkErrorMsg, setLinkErrorMsg] = useState('');
	
	useEffect(() => {
		const validateLink = async () => {
			const urlParams = new URLSearchParams(window.location.search);
			const tokenId = urlParams.get('id');
			if (!tokenId) {
				setIsLinkInvalid(true);
				setLinkErrorMsg("Access Denied: Missing secure token.");
				return;
			}

			try {
				await axios.post('/odata/v4/supplier/validateToken', { token: tokenId });
			} catch (error) {
				setIsLinkInvalid(true);
				if (error.response && error.response.status === 404) {
					setLinkErrorMsg("This secure link is invalid or does not exist.");
				} else if (error.response && error.response.status === 403) {
					setLinkErrorMsg("This secure link has expired or exceeded usage limits.");
				} else {
					setLinkErrorMsg("Unable to validate link. Please try again.");
				}
			}
		};
		validateLink();
	}, []);

	useEffect(() => {
		let timer;
		if (isVerified) {
		timer = setTimeout(() => {
			setIsVerified(false);
			setVerifiedEmail('');
			setVerifiedCode('');
			setCurrentStep(0);
			message.warning("Session timed out (15 min). Please login again.");
		}, 1000 * 60 * 3);
		}
		return () => clearTimeout(timer);
	}, [isVerified]);
    
	if (isLinkInvalid) {
		return (
			<div style={{
				height: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center',
				backgroundColor: '#f0f2f5', fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
			}}>
				<div style={{
					background: 'white', width: '400px', padding: '24px', borderRadius: '8px',
					textAlign: 'center', border: '1px solid #ff4d4f',
					boxShadow: '0 1px 2px -2px rgba(0, 0, 0, 0.16), 0 3px 6px 0 rgba(0, 0, 0, 0.12), 0 5px 12px 4px rgba(0, 0, 0, 0.09)'
				}}>
					<h3 style={{ margin: '0 0 0.5em', color: '#ff4d4f', fontWeight: 600, fontSize: '24px' }}>Link Invalid</h3>
					<p style={{ margin: '0 0 1em', color: 'rgba(0, 0, 0, 0.45)', fontSize: '14px', lineHeight: '1.5' }}>
						{linkErrorMsg || "This secure link is invalid or does not exist."}
					</p>
					<p style={{ margin: '0 0 1em', color: 'rgba(0, 0, 0, 0.45)', fontSize: '14px', lineHeight: '1.5' }}>
						Please check your URL or contact support to request a new link.
					</p>
				</div>
			</div>
		);
	}
	const handleVerify = async (values) => {
		const urlParams = new URLSearchParams(window.location.search);
		const tokenId = urlParams.get('id');

		if (!tokenId) {
			return message.error("Missing secure link token. Please use the link from your email.");
		}

		const hide = message.loading('Verifying...', 0);
		try {
			const res = await axios.post('/odata/v4/supplier/verifyAccessCode', {
				email: values.email, 
				code: values.code,
				token: tokenId
			});

			const result = JSON.parse(res.data.value);

			if (result.valid) {
				hide();
				message.success(`Welcome, ${result.supplierName}!`);
				setVerifiedSupplierName(result.supplierName);
				setVerifiedEmail(values.email);
				setVerifiedCode(values.code);
				setIsVerified(true);

				form.setFieldsValue({ supplierName: result.supplierName });
			} else {
				hide();
				if (result.status === 'LOCKED') {
					setIsLocked(true);
				}
				message.error(result.error || 'Verification failed.');
			}
		} catch (error) {
			hide();
			console.log("Error: ", error.message)
			message.error('System Error');
		}
	};

	const handleFileChange = (info) => {
		let newFileList = [...info.fileList];
		newFileList = newFileList.slice(-1);
		setFileList(newFileList);
	};

	const readFileAsBase64 = (file) => new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			const result = String(reader.result || '');
			const idx = result.indexOf(',');
			resolve(idx >= 0 ? result.slice(idx + 1) : result);
		};
		reader.onerror = () => reject(new Error('Failed to read file'));
		reader.readAsDataURL(file);
	});

	const handleAddItem = () => {
		setItems([...items, { key: Date.now(), goodsName: '', quantity: '', unit: '' }]);
	};
	const handleDeleteItem = (key) => {
		if (items.length <= 1) {
			const resetItems = items.map(item => {
				if (item.key === key) {
					return { ...item, goodsName: '', quantity: '', unit: '' };
				}
				return item;
			});
			setItems(resetItems);
			message.info('Cleared all input informations.');
		} else {
			setItems(items.filter(item => item.key !== key));
		}
	};
	const handleItemChange = (key, field, value) => {
		setItems(items.map(item => item.key === key ? { ...item, [field]: value } : item));
	};

	const handleReview = () => {
		const invalidName = items.filter(item => !item.goodsName || item.goodsName.trim() === '');
		if (invalidName.length > 0) {
			return message.error('Goods Name should not be empty.');
		}

		const invalidQuantity = items.filter(item => Number(item.quantity) <= 0);
		if (invalidQuantity.length > 0) {
			return message.error('Quantity should be greater than 0.');
		}

		const invalidUnit = items.filter(item => !item.unit || item.unit.trim() === '');
		if (invalidUnit.length > 0) {
			return message.error('Please choose the Unit.');
		}
		setCurrentStep(1);
	};

	const handleSubmit = async () => {
		try {
			setUploading(true);
			const hasFile = fileList.length > 0;
			const file = hasFile ? fileList[0] : null;
			let fileBase64 = null;
			let fileName = null;
			let mediaType = null;

			if (hasFile) {
				const rawFile = file.originFileObj || file;
				fileBase64 = await readFileAsBase64(rawFile);
				fileName = rawFile.name || file.name || null;
				mediaType = rawFile.type || 'application/pdf';
			}

			const payload = {
				supplierName: verifiedSupplierName,
				submissionDate: new Date().toISOString(),
				userTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
				fileName,
				mediaType,
				content: fileBase64,
				items: items.map(item => ({
					ID: uuid(),
					goodsName: item.goodsName,
					quantity: Number(item.quantity),
					unit: item.unit
				}))
			};
			await axios.post('/odata/v4/supplier/Submissions', payload, {
				headers: {
					'x-supplier-email': verifiedEmail,
					'x-access-code': verifiedCode
				}
			});
			setCurrentStep(2);
		} catch (e) { message.error(e.message); } finally { setUploading(false); }
	};

	const overviewColumns = [
		{ title: 'Goods Name', dataIndex: 'goodsName' },
		{ title: 'Quantity', dataIndex: 'quantity' },
		{ title: 'Unit', dataIndex: 'unit' },
	];

	const columns = [
		{ title: 'Goods Name', dataIndex: 'goodsName', render: (text, record) => <Input value={text} onChange={e => handleItemChange(record.key, 'goodsName', e.target.value)} /> },
		{
			title: 'Quantity',
			dataIndex: 'quantity',
			width: 100,
			render: (text, record) => (
				<Input
					type="number"
					min={1}
					value={text}
					onChange={e => handleItemChange(record.key, 'quantity', e.target.value)}
				/>
			)
		},
		{
			title: 'Unit',
			dataIndex: 'unit',
			width: 120,
			render: (text, record) => (
				<Select value={text} style={{ width: '100%' }} onChange={value => handleItemChange(record.key, 'unit', value)}>
					<Option value="pcs">pcs</Option>
					<Option value="kg">kg</Option>
					<Option value="box">box</Option>
					<Option value="set">set</Option>s
					<Option value="L">L</Option>
					<Option value="mL">mL</Option>
					<Option value="m">m</Option>
					<Option value="cm">cm</Option>
				</Select>
			)
		},
		{ title: 'Action', width: 60, render: (_, record) => <Button danger icon={<DeleteOutlined />} onClick={() => handleDeleteItem(record.key)} /> },
	];

	if (isLocked) {
		return (
			<div style={{ height: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', background: '#f0f2f5' }}>
				<Card style={{ width: 400, textAlign: 'center', borderColor: '#ff4d4f' }}>
					<LockOutlined style={{ fontSize: 48, color: '#ff4d4f', marginBottom: 20 }} />
					<Title level={3} style={{ color: '#ff4d4f' }}>Access Locked</Title>
					<Text type="secondary">Maximum password attempts exceeded.</Text>
					<br />
					<Text>Please contact support to request a new link.</Text>
				</Card>
			</div>
		);
	}

	if (!isVerified) {
		return (
			<div style={{ height: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', background: '#f0f2f5' }}>
				<Card style={{ width: 400 }}>
					<div style={{ height: 32, marginBottom: 16, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
						<img src={schwarzLogoUrl} alt="Schwarz IT" style={{ height: 32, width: 'auto', objectFit: 'contain', display: 'block' }} />
					</div>
					<Title level={3} style={{ textAlign: 'center' }}>Supplier Login</Title>
					<Form form={loginForm} onFinish={handleVerify} layout="vertical">
						<Form.Item name="email" rules={[{ required: true }]}><Input prefix={<MailOutlined />} placeholder="Email" /></Form.Item>
						<Form.Item name="code" rules={[{ required: true }]}><Input.Password prefix={<LockOutlined />} placeholder="Code" /></Form.Item>
						<Button type="primary" htmlType="submit" block>Verify</Button>
					</Form>
				</Card>
			</div>
		);
	}

	return (
		<div style={{ padding: '40px 20px', background: '#f0f2f5', minHeight: '100vh' }}>
			<Card style={{ maxWidth: 800, margin: '0 auto' }}>
				<div style={{ height: 34, marginBottom: 10, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
					<img src={schwarzLogoUrl} alt="Schwarz IT" style={{ height: 34, width: 'auto', objectFit: 'contain', display: 'block' }} />
				</div>
				<Title level={2} style={{ textAlign: 'center' }}>Supplier Portal</Title>
				<Steps current={currentStep} style={{ marginBottom: 40 }}>
					<Step title="Fill" /><Step title="Review" /><Step title="Done" />
				</Steps>

				{currentStep === 0 && (
					<Form form={form} layout="vertical" initialValues={{ supplierName: verifiedSupplierName }}>
						<Card title="Information" bordered={false}>
							<Form.Item label="Supplier Name" name="supplierName">
								<Input disabled />
							</Form.Item>
							<Form.Item label="Date"><DatePicker disabled style={{ width: '100%' }} placeholder={new Date().toLocaleDateString()} /></Form.Item>
						</Card>
						<Divider />
						<Card title="Items" bordered={false} extra={<Button onClick={handleAddItem}>Add</Button>}>
							<Table dataSource={items} columns={columns} pagination={false} size="small" />
						</Card>
						<Divider />
						<Card title="Upload Document (Optional)" bordered={false}>
							<Upload.Dragger
								fileList={fileList}
								onChange={handleFileChange}
								beforeUpload={() => false}
								accept=".pdf"
								maxCount={1}
								onRemove={() => setFileList([])}
							>
								<p className="ant-upload-drag-icon"><UploadOutlined /></p>
								<p className="ant-upload-text">Click or drag PDF file here (Optional)</p>
							</Upload.Dragger>
						</Card>
						<div style={{ marginTop: 20, textAlign: 'center' }}>
							<Button type="primary" size="large" onClick={handleReview}>Review</Button>
						</div>
					</Form>
				)}

				{currentStep === 1 && (
					<div className="review-section">
						<Card title="Review Information" bordered={false}>
							<p><strong>Supplier Name:</strong> {verifiedSupplierName}</p>
							<p><strong>Date:</strong> {new Date().toLocaleDateString()}</p>
						</Card>
						<Divider />
						<Card title="Review Items" bordered={false}>
							<Table dataSource={items} columns={overviewColumns} pagination={false} size="small" />
						</Card>
						<Divider />
						<Card title="Review Document" bordered={false}>
							{fileList.length > 0 ? (
								<p><SafetyCertificateOutlined /> {fileList[0].name}</p>
							) : (
								<p>No document attached</p>
							)}
						</Card>
						<div style={{ marginTop: 20, textAlign: 'center' }}>
							<Space>
								<Button size="large" onClick={() => setCurrentStep(0)}>Back</Button>
								<Button type="primary" size="large" onClick={handleSubmit} loading={uploading}>Submit</Button>
							</Space>
						</div>
					</div>
				)}

				{currentStep === 2 && <Result status="success" title="Submitted!" />}
			</Card>
		</div>
	);
}

export default App;